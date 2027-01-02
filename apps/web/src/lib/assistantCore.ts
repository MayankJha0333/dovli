// The assistant's page logic, with no React, editor or server in it (tested in assistantCore.test.ts).
//
//   pageListing    the open page as numbered blocks ([b1] # Title, [b2] text…) for the AI to read.
//                  Short numbers instead of real block ids: fewer tokens, and nothing to misspell.
//   parseReply     the AI's answer: a JSON object { reply, changes }. Anything that isn't valid is
//                  dropped, and a reply that isn't JSON at all is still shown as text.
//   applyChanges   the changes, on a copy of the page's blocks. The app then puts the result in the
//                  editor in one step, so one ⌘Z undoes the whole thing (like Craft's Assistant).
//
// Changes the AI can ask for (Craft's Assistant can do the same kinds of edit):
//   insert        new Markdown at the start/end, or before/after/inside a block
//   update        rewrite one block (and keep what's nested inside it unless the new text has its own)
//   replace_text  swap some words inside one block (review fixes: several can touch the same block)
//   delete        remove blocks
//   move          reorder blocks
//   replace_page  restructure the whole page (refused when the page was too long to read in full)
//
// And around the page (carried out by workspaceCore.ts, and boardCore.ts for a whiteboard):
//   create_page, set_title, set_icon, favourite, move_page, trash_page, open_page
//   set_look      the page's style, font, cover, colours, width and dividers
//   set_theme     the look of the whole app
//   update_shape, add_shape, connect, delete_shapes, add_diagram, redraw_board   a whiteboard

import { blockToMarkdown, flattenBlocks, flowchartToMermaid, markdownToBlocks, own, type PageLook } from "@dovli/core";
import { APP_THEMES, COVER_PRESETS, DIVIDER_STYLES, PAGE_FONTS, PAGE_STYLES, isThemePreference, type ThemePreference } from "@dovli/theme";
import { cleanColor, type ShapeKind, type Side } from "./boardCore";

export type Position = "start" | "end" | "after" | "before" | "inside";

/** What to change about a page's look. null puts that part back to plain. */
export type LookChange = { [K in keyof PageLook]?: PageLook[K] | null } & { style?: string | null; cover?: string | null };

/**
 * Something the AI asked the app to do. `page` names the page it is about ("p3", as in the list of
 * pages the AI was shown, or the title of one made in the same answer); left out, it's the open one.
 */
export type Change =
  | { op: "insert"; position: Position; block_id?: string; markdown: string; page?: string }
  | { op: "update"; block_id: string; markdown: string; page?: string }
  | { op: "replace_text"; block_id: string; find: string; replace: string; page?: string }
  | { op: "delete"; block_ids: string[]; page?: string }
  | { op: "move"; block_ids: string[]; position: Position; block_id?: string; page?: string }
  | { op: "replace_page"; markdown: string; page?: string; /** It leaves none of the page's words (worked out from the page, never the AI's to say). */ empties?: boolean }
  | { op: "set_title"; title: string; page?: string }
  | { op: "create_page"; title: string; markdown: string; icon?: string; kind?: "board"; mermaid?: string; inside?: string }
  | { op: "set_icon"; icon: string; page?: string }
  | { op: "favourite"; on: boolean; page?: string }
  | { op: "move_page"; page?: string; inside: string }
  | { op: "trash_page"; page?: string }
  | { op: "open_page"; page: string }
  | { op: "set_look"; look: LookChange; page?: string }
  | { op: "set_theme"; theme: ThemePreference }
  | { op: "update_shape"; shape: string; label?: string; color?: string; page?: string }
  | { op: "add_shape"; label: string; kind: ShapeKind; color?: string; from?: string; to?: string; arrow_label?: string; side?: Side; page?: string }
  | { op: "connect"; from: string; to: string; label?: string; page?: string }
  | { op: "delete_shapes"; shapes: string[]; page?: string }
  | { op: "add_diagram"; mermaid: string; page?: string }
  | { op: "redraw_board"; mermaid: string; page?: string };

/** Where "inside" puts a page that belongs to no other. */
export const TOP = "top";

export interface PageListing {
  /** The page as numbered blocks, one per line (continuation lines indented). */
  text: string;
  /** Real block ids, in listing order: [b1] is ids[0]. */
  ids: string[];
  /** True when the page was too long and the listing stops early. */
  truncated: boolean;
}

export const MAX_LISTING = 24_000; // characters, about 6,000 tokens
const MAX_CHANGES = 25;
/** How many pages the AI can ask to read at once. */
export const MAX_READ = 4;
const MAX_MARKDOWN = 60_000;
const POSITIONS: Position[] = ["start", "end", "after", "before", "inside"];

/* ---------------------------------------------------------------- reading a page */

/** `start` carries on the numbering from another page shown before this one, so a number means one block. */
export function pageListing(blocks: any[] | undefined, maxChars = MAX_LISTING, start = 0): PageListing {
  const out: string[] = [];
  const ids: string[] = [];
  let size = 0;
  let truncated = false;
  for (const { block, depth } of flattenBlocks(blocks ?? [])) {
    const tag = `[b${start + ids.length + 1}] `;
    const pad = "  ".repeat(depth);
    const md = blockToMarkdown(block);
    // A flowchart is only an id in Markdown: show what's in it, so its boxes can be read and changed.
    const flow = block.type === "flowchart" ? flowchartToMermaid(String(block.props?.scene ?? "")) : null;
    if (flow) md.push("(what it shows:)", ...flow.slice(0, 3_000).split("\n"));
    const text = md.length ? md : [""];
    const line = text.map((l, i) => (i === 0 ? tag + pad + l : " ".repeat(tag.length) + pad + l)).join("\n");
    if (size + line.length > maxChars) {
      truncated = true;
      break;
    }
    out.push(line);
    ids.push(block.id);
    size += line.length + 1;
  }
  // A blank page is one empty line: say nothing, so the AI sees "(The page is empty.)" rather than "[b1]".
  const blank = out.every((l) => /^\[b\d+\]\s*$/.test(l));
  return { text: blank ? "" : out.join("\n"), ids, truncated };
}

/* ---------------------------------------------------------------- reading the AI's answer */

const str = (v: unknown, max = MAX_MARKDOWN) => (typeof v === "string" ? v.slice(0, max) : null);
/**
 * Markdown from the AI, minus things it sometimes copies from what it was shown: the
 * <page title="…"> wrapper around the page, and the [b12] numbers at the start of lines.
 */
export function cleanMarkdown(md: string): string {
  return md
    .split("\n")
    .filter((l) => !/^\s*<page (id="p\d+" )?title="[^"]*">\s*$/.test(l) && !/^\s*<\/page>\s*$/.test(l))
    .map((l) => l.replace(/^(\s*)\[b\d+\] ?/, "$1"))
    .join("\n")
    .trim();
}
const markdownOf = (v: unknown) => {
  const s = str(v);
  return s === null ? null : cleanMarkdown(s);
};
/** One line of words, or undefined when there are none. */
const words = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max).trim() || undefined : undefined);
const iconOf = (v: unknown) => {
  const icon = str(v, 8)?.trim();
  return icon ? [...icon].slice(0, 2).join("") : undefined;
};
/** An item of a list named by its id or its name ("Citrus" → "citrus"). */
const named = (list: { id: string; name: string }[], v: unknown) => {
  const t = words(v, 60)?.toLowerCase().replace(/^g:/, "");
  return t ? list.find((x) => x.id === t || x.name.toLowerCase() === t)?.id : undefined;
};
const PLAIN = new Set(["none", "plain", "default", "off", "remove"]);

/** The parts of a look that exist in Dovli. Anything else the AI made up is left out. */
function cleanLook(c: any): LookChange | null {
  const look: LookChange = {};
  const plain = (v: unknown) => v === null || (typeof v === "string" && PLAIN.has(v.trim().toLowerCase()));
  const pick = <K extends keyof LookChange>(key: K, value: LookChange[K] | undefined) => {
    if (plain(c[key])) look[key] = null as LookChange[K];
    else if (value !== undefined) look[key] = value;
  };
  pick("style", named(PAGE_STYLES, c.style));
  const cover = named(COVER_PRESETS, c.cover);
  pick("cover", cover && `g:${cover}`);
  const font = words(c.font, 20)?.toLowerCase();
  pick("font", font && own(PAGE_FONTS, font) ? (font as PageLook["font"]) : undefined);
  pick("divider", DIVIDER_STYLES.find((d) => d.id === words(c.divider, 20)?.toLowerCase())?.id);
  for (const k of ["backdrop", "paper", "ink", "accent"] as const) pick(k, typeof c[k] === "string" && /^#[0-9a-f]{6}$/i.test(c[k].trim()) ? c[k].trim().toLowerCase() : undefined);
  if (typeof c.wide === "boolean") look.wide = c.wide;
  return Object.keys(look).length ? look : null;
}

const SHAPE_KINDS: ShapeKind[] = ["box", "diamond", "ellipse", "text"];
const SIDES: Side[] = ["right", "below", "left", "above"];
/** Mermaid, with the code fence the AI may have put around it taken off. */
const mermaidOf = (v: unknown) => str(v, 20_000)?.replace(/^\s*```(?:mermaid)?\s*\n?/i, "").replace(/\n?\s*```\s*$/, "").trim() || undefined;

const idList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 500) : []);
/** The ids to work on, all of them or none: a list with something else in it can't be trusted to mean the rest. */
const targets = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? idList(v) : []);
/** What to change and where. Some models fill in every field: one of these left blank is the same as none. */
const PLACES = new Set(["page", "page_id", "block_id", "block", "block_ids", "blocks", "position", "inside", "parent", "to", "from", "shape", "shapes", "on"]);
/** The page or shape the AI named. Undefined when it named none, null when what's there isn't a name. */
const target = (v: unknown) => (v === undefined || v === null ? undefined : (words(v, 200) ?? null));
/** Something is there, and it isn't text. */
const notText = (v: unknown) => v !== undefined && v !== null && typeof v !== "string";

/**
 * One change as the app can trust it, or null. What to change (the page, the block, the shape, where)
 * is never guessed: when it's there but makes no sense the change is dropped, because leaving it out
 * would mean something wider, like "the open page".
 */
function cleanChange(given: any): Change | null {
  if (!given || typeof given !== "object") return null;
  const c: any = Object.fromEntries(Object.entries(given).filter(([k, v]) => !(PLACES.has(k) && typeof v === "string" && !v.trim())));
  const block_id = str(c.block_id ?? c.block, 40)?.trim() || undefined;
  const pages = [target(c.page), target(c.page_id)];
  if (pages.includes(null)) return null;
  const ref = pages[0] ?? pages[1];
  const page = ref ? { page: ref } : {};
  const position: Position = c.position ?? "end";
  if (c.op === "insert" || c.op === "move") {
    if (!POSITIONS.includes(position)) return null;
    // At the start or the end, no block is needed.
    if (!block_id && (c.block_id ?? c.block) != null && c.position !== "start" && c.position !== "end") return null;
  }
  switch (c.op) {
    case "insert": {
      const markdown = markdownOf(c.markdown);
      return markdown?.trim() ? { op: "insert", position, block_id, markdown, ...page } : null;
    }
    case "update": {
      const markdown = markdownOf(c.markdown);
      return block_id && markdown !== null ? { op: "update", block_id, markdown, ...page } : null;
    }
    case "replace_text": {
      const find = str(c.find, 2_000);
      const replace = str(c.replace, 4_000);
      return block_id && find?.trim() && replace !== null && find !== replace ? { op: "replace_text", block_id, find, replace, ...page } : null;
    }
    case "delete": {
      const block_ids = targets(c.block_ids ?? c.blocks);
      return block_ids.length ? { op: "delete", block_ids, ...page } : null;
    }
    case "move": {
      const block_ids = targets(c.block_ids ?? c.blocks);
      return block_ids.length ? { op: "move", block_ids, position, block_id, ...page } : null;
    }
    case "replace_page": {
      const markdown = markdownOf(c.markdown);
      return markdown !== null ? { op: "replace_page", markdown, ...page } : null;
    }
    case "set_title": {
      const title = str(c.title, 200)?.trim();
      return title ? { op: "set_title", title, ...page } : null;
    }
    case "create_page": {
      const title = str(c.title, 200)?.trim();
      const inside = target(c.inside ?? c.parent);
      if (!title || inside === null || notText(c.markdown) || notText(c.mermaid)) return null;
      const icon = iconOf(c.icon);
      const mermaid = mermaidOf(c.mermaid);
      const board = c.kind === "board" || c.kind === "whiteboard";
      return { op: "create_page", title, markdown: markdownOf(c.markdown) ?? "", ...(icon ? { icon } : {}), ...(board ? { kind: "board", ...(mermaid ? { mermaid } : {}) } : {}), ...(inside ? { inside } : {}) };
    }
    case "set_icon": {
      const icon = iconOf(c.icon);
      return icon ? { op: "set_icon", icon, ...page } : null;
    }
    case "favourite":
    case "favorite":
      return typeof (c.on ?? true) === "boolean" ? { op: "favourite", on: c.on ?? true, ...page } : null;
    case "move_page": {
      const inside = words(c.inside ?? c.to, 200);
      return inside ? { op: "move_page", inside, ...page } : null;
    }
    case "trash_page":
      return { op: "trash_page", ...page };
    case "open_page":
      return ref ? { op: "open_page", page: ref } : null;
    case "set_look": {
      const look = cleanLook({ ...c, ...(c.look && typeof c.look === "object" ? c.look : {}) });
      return look ? { op: "set_look", look, ...page } : null;
    }
    case "set_theme": {
      const theme = named(APP_THEMES, c.theme) ?? words(c.theme, 20)?.toLowerCase();
      return isThemePreference(theme) ? { op: "set_theme", theme } : null;
    }
    case "update_shape": {
      const shape = words(c.shape, 200);
      const label = words(c.label, 200);
      const color = cleanColor(c.color ?? c.colour);
      return shape && (label || color) ? { op: "update_shape", shape, ...(label ? { label } : {}), ...(color ? { color } : {}), ...page } : null;
    }
    case "add_shape": {
      const label = words(c.label, 200);
      const [from, to, arrow_label] = [target(c.from), target(c.to), words(c.arrow_label, 80)];
      if (!label || from === null || to === null) return null;
      const color = cleanColor(c.color ?? c.colour);
      return {
        op: "add_shape", label, kind: SHAPE_KINDS.includes(c.kind) ? c.kind : "box",
        ...(color ? { color } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}), ...(arrow_label ? { arrow_label } : {}), ...(SIDES.includes(c.side) ? { side: c.side } : {}), ...page,
      };
    }
    case "connect": {
      const [from, to, label] = [words(c.from, 200), words(c.to, 200), words(c.label, 80)];
      return from && to ? { op: "connect", from, to, ...(label ? { label } : {}), ...page } : null;
    }
    case "delete_shapes": {
      const shapes = targets(c.shapes ?? (c.shape ? [c.shape] : []));
      return shapes.length ? { op: "delete_shapes", shapes, ...page } : null;
    }
    case "add_diagram":
    case "redraw_board": {
      const mermaid = mermaidOf(c.mermaid ?? c.markdown);
      return mermaid ? { op: c.op, mermaid, ...page } : null;
    }
    default:
      return null;
  }
}

const blank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
/**
 * Whether the AI meant to change something with an item of its "changes". Some models fill the list
 * when there's nothing to do: with null, {"op":"none"}, a change with nothing in it or one that
 * changes words to the same words.
 */
function meant(c: any): boolean {
  if (cleanChange(c)) return true;
  if (!c || typeof c !== "object" || typeof c.op !== "string" || /^\W*(none|null|nothing|no[-_ ]?op|no[-_ ]?change)?\W*$/i.test(c.op)) return false;
  if (c.op === "replace_text" && typeof c.find === "string" && c.find === c.replace) return false;
  // Where to add nothing doesn't make it something.
  const asked = Object.entries(c).filter(([k]) => k !== "op" && k !== "position" && !(c.op === "insert" && PLACES.has(k)));
  return !asked.length || asked.some(([, v]) => !blank(v));
}

/** An answer from the AI. Besides changing things it can ask to read pages first, or hand a question to the whiteboard's guide. */
export interface Answer {
  reply: string;
  changes: Change[];
  /** Pages it needs to see before it can answer ("p3"). */
  read?: string[];
  /** On a whiteboard: this is a question to explain by drawing. */
  explain?: boolean;
  /** Why the person has to agree to the changes first, in words for them: the answer wasn't just its JSON. */
  waits?: string;
}

interface Collected {
  reply: string;
  raw: any[];
  read?: string[];
  explain?: boolean;
}

/** The reply and raw changes in a parsed answer: an object, or (some models) a list mixing the object and stray changes. */
function collect(v: any): Collected | null {
  if (Array.isArray(v)) {
    let reply = "";
    const raw: any[] = [];
    let found = false;
    for (const x of v) {
      if (!x || typeof x !== "object") continue;
      if (typeof x.op === "string") {
        raw.push(x);
        found = true;
        continue;
      }
      const inner = collect(x);
      if (inner) {
        reply ||= inner.reply;
        raw.push(...inner.raw);
        found = true;
      }
    }
    return found ? { reply, raw } : null;
  }
  if (!v || typeof v !== "object") return null;
  if (typeof v.op === "string") return { reply: "", raw: [v] };
  const reply = typeof v.reply === "string" ? v.reply.trim() : typeof v.message === "string" ? v.message.trim() : "";
  const raw = Array.isArray(v.changes) ? v.changes : [];
  const read = idList(v.read).map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, MAX_READ);
  const explain = v.explain === true;
  return reply || raw.length || read.length || explain || "changes" in v ? { reply, raw, ...(read.length ? { read } : {}), ...(explain ? { explain } : {}) } : null;
}

/** Where the JSON object or list that opens at `start` ends, or -1 when it never closes. */
function jsonEnd(text: string, start: number): number {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === "\\") i++;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === "{" || ch === "[") depth++;
    else if ((ch === "}" || ch === "]") && --depth === 0) return i;
  }
  return -1;
}

/**
 * Every piece of JSON in the AI's answer: the whole of it, or what's inside a code fence or between
 * chatter. Some models (Claude Code, now and then) answer twice, the second time to correct the first,
 * so the last one comes first.
 */
export const jsonCandidates = (raw: string): unknown[] => jsonPieces(raw.trim()).map((p) => p.value);

type JsonPiece = { value: any; start: number; end: number };
/** The same, with where each piece is in the text. */
function jsonPieces(text: string): JsonPiece[] {
  try {
    return [{ value: JSON.parse(text), start: 0, end: text.length }];
  } catch {
    /* something is around it */
  }
  const out: JsonPiece[] = [];
  // A "{" or "[" that isn't JSON (a [note] in the chatter) costs one try, and there's an end to those.
  for (let at = 0, tries = 0; tries < 200; tries++) {
    const next = text.slice(at).search(/[{[]/);
    if (next < 0) break;
    const start = at + next;
    const end = jsonEnd(text, start);
    // Broken or cut off JSON is skipped whole: a change found inside it must not be made on its own.
    const json = /^[{[]\s*["{]/.test(text.slice(start, start + 40));
    if (end < 0 && json) break;
    at = json ? end + 1 : start + 1;
    if (end < 0) continue;
    try {
      out.unshift({ value: JSON.parse(text.slice(start, end + 1)), start, end: end + 1 });
      at = end + 1;
    } catch {
      /* not JSON */
    }
  }
  return out;
}

/** The answer when it is JSON and nothing else (a code fence around it aside). */
function onlyJson(text: string): unknown {
  for (const t of [text, /^```\w*\s*([\s\S]*?)\s*```$/.exec(text)?.[1]]) {
    if (!t) continue;
    try {
      return JSON.parse(t);
    } catch {
      /* there is more to it */
    }
  }
  return undefined;
}

const says = (v: any) => !!v && typeof v === "object" && (typeof v.reply === "string" || typeof v.message === "string");
/** JSON among other words that is the AI's own answer: it has a reply and says what to do. A lone change there is only something it mentions. */
const isAnswer = (v: any) => (Array.isArray(v) ? v.some(says) : says(v) && (Array.isArray(v.changes) || Array.isArray(v.read) || v.explain === true));

const asQuote = (t: string) => `“${t}”`;

/**
 * What the AI said around the JSON in its text, or "" when there are no other words. The reply in
 * that JSON is never said in place of them: the AI may only be quoting it. With changes to check the
 * JSON is left out. With none (`quote`) leaving it out could lose the whole answer, so its reply is
 * shown where it stood, as a quote.
 */
function saidAround(text: string, pieces: JsonPiece[], quote: boolean): string {
  const own = pieces.filter((p) => says(p.value) || isAnswer(p.value));
  let marked = text;
  own.forEach((p, i) => (marked = `${marked.slice(0, p.start)}\0${i}\0${marked.slice(p.end)}`)); // the last comes first, so the places before it stay right
  // Out of its code fence, then: words, the number of a piece, words, and so on.
  const parts = marked.replace(/(`{1,8})\w{0,20}\s*(\0\d+\0)\s*\1/g, "$2").split(/\0(\d+)\0/);
  if (!parts.some((words, n) => n % 2 === 0 && words.trim())) return "";
  const shown = new Set([""]);
  let said = "";
  let space = "";
  parts.forEach((part, n) => {
    if (n % 2) {
      const reply = (quote && collect(own[Number(part)]?.value)?.reply) || "";
      if (shown.has(reply)) return;
      shown.add(reply);
      said += `\n\n${asQuote(reply)}`;
      space = "\n";
      return;
    }
    const words = part.trim();
    space += part.slice(0, part.length - part.trimStart().length);
    if (!words) return;
    said += `${space.includes("\n") ? "\n\n" : " "}${words}`;
    space = part.slice(part.trimEnd().length);
  });
  return said.trim();
}

/**
 * Pull { reply, changes } out of the AI's answer, however it was wrapped.
 *
 * An answer can hold JSON the AI is only talking about: a page may have some on it, put there to be
 * carried out. What the JSON says can't tell the two apart, so the form of the answer does. One JSON
 * object and nothing else is its answer. From anything else only a whole answer counts (the last one
 * with changes: the ones before may be a first go), its changes wait for the person, and the words
 * shown are the AI's own around it.
 *
 * On the last round it can't read any more pages, so asking to doesn't hold back its changes.
 */
export function parseReply(raw: string, { lastRound = false }: { lastRound?: boolean } = {}): Answer {
  const text = raw.trim();
  const only = onlyJson(text);
  const pieces = only === undefined ? jsonPieces(text) : [];
  const found = only === undefined ? pieces.map((p) => p.value) : [only];
  const answers = (only === undefined ? found.filter(isAnswer) : found).map(collect).filter((a): a is Collected => !!a);
  const got = answers.find((a) => a.raw.some(meant)) ?? answers[0];
  if (got) {
    const changes = got.raw.slice(0, MAX_CHANGES).map(cleanChange).filter((x: Change | null): x is Change => !!x);
    const waits = only === undefined ? "The answer came with extra text, so check these first." : Array.isArray(only) || "op" in (only as object) ? "The answer didn't come in the usual form, so check these first." : null;
    if (got.explain && !changes.length) return { reply: got.reply, changes, explain: true };
    // It can't change what it hasn't read yet: the changes come with the next answer.
    if (got.read && !lastRound) return { reply: got.reply, changes: [], read: got.read };
    // Several answers and no other words: which one's reply goes with the changes would be a guess.
    const reply = only !== undefined ? got.reply : saidAround(text, pieces, !changes.length) || (changes.length ? "Here's what I'd change." : got.reply);
    const stuck = got.read ? "I couldn't read everything I needed for that, so nothing was changed. Open the page it's about and ask me there." : "I'm not sure how to help with that.";
    // It may say it's done, but nothing it asked for made sense.
    if (!changes.length && got.raw.some(meant)) return { reply: [reply, "I couldn't work out what to change from my own answer, so nothing was changed. Please ask again."].filter(Boolean).join("\n\n"), changes };
    return { reply: reply || (changes.length ? "Done." : stuck), changes, ...(changes.length && waits ? { waits } : {}) };
  }
  if (found.some(says)) return { reply: saidAround(text, pieces, true) || collect(found.find(says))?.reply || text, changes: [] };
  // Broken JSON: show the words before it, or its reply if one can be found, never the raw JSON, and change nothing.
  const m = found.length ? null : /"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
  if (m) {
    try {
      // It says what it changed, but the changes can't be read: don't leave the person thinking it's done.
      const lost = /"op"\s*:/.test(text) ? "\n\nSomething went wrong writing that down, so nothing was changed. Please ask again." : "";
      const before = text.slice(0, text.search(/(?:`{1,8}\w{0,20}\s*)?[{[]\s*["{]/)).trim();
      const reply: string = JSON.parse(`"${m[1]}"`);
      return { reply: (!before ? reply : lost ? before : `${before}\n\n${asQuote(reply)}`) + lost, changes: [] };
    } catch {
      /* fall through */
    }
  }
  if (/^\s*[[{]/.test(text)) return { reply: "Sorry, my answer came out garbled. Please ask again.", changes: [] };
  return { reply: text || "I'm not sure how to help with that.", changes: [] };
}

/* ---------------------------------------------------------------- changing a page */

/** The changes to what's written in a page. */
export type ContentChange = Extract<Change, { op: "insert" | "update" | "replace_text" | "delete" | "move" | "replace_page" }>;

export interface Applied {
  blocks: any[];
  /** What happened, in plain words, for the chat. */
  done: string[];
  /** What couldn't be done, and why. */
  skipped: string[];
  /** The first block that changed, to scroll to. */
  focus?: string;
}

const clipText = (t: string, n: number) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);

/**
 * Where `find` is in `text`, forgiving the small differences an AI makes when it quotes:
 * curly vs straight quotes and apostrophes, dashes, extra spaces, and Markdown marks
 * (**, *, _, ~~, ==, `) inside the quoted words.
 */
export function findLoose(text: string, find: string): { start: number; end: number } | null {
  const exact = text.indexOf(find);
  if (exact >= 0) return { start: exact, end: exact + find.length };
  const marks = "(?:\\*\\*|\\*|__|_|~~|==|`)*"; // Markdown marks that may sit between the words
  const pattern = find
    .trim()
    .replace(/\s+/g, " ")
    .split("")
    .map((ch) => {
      if (ch === " ") return "\\s+";
      if (/['‘’]/.test(ch)) return "['‘’]";
      if (/["“”]/.test(ch)) return '["“”]';
      if (/[-–—]/.test(ch)) return "[-–—]";
      return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join(marks);
  if (!pattern) return null;
  try {
    const m = new RegExp(pattern).exec(text) ?? new RegExp(pattern, "i").exec(text);
    return m ? { start: m.index, end: m.index + m[0].length } : null;
  } catch {
    return null;
  }
}

/** Blocks Markdown can't hold. A full rewrite must never lose these; they're kept at the end if the AI left them out. */
const KEEP_TYPES = new Set(["subpage", "flowchart", "dataTable", "image", "file", "video", "audio", "pdf", "excalidraw", "embed"]);

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function applyChanges(
  blocks: any[] | undefined,
  changes: ContentChange[],
  listing: Pick<PageListing, "ids" | "truncated">,
  opts: { findPage?: (title: string) => { id: string; title: string } | null } = {},
): Applied {
  let doc: any[] = structuredClone(blocks ?? []);
  const result: Applied = { blocks: doc, done: [], skipped: [] };
  const counts = { added: 0, updated: 0, removed: 0, moved: 0, fixed: 0 };

  const realId = (id: string | undefined) => {
    if (!id) return undefined;
    const m = /^\[?b(\d+)\]?$/i.exec(id.trim());
    return m ? listing.ids[Number(m[1]) - 1] : id;
  };
  const existing = () => new Map(flattenBlocks(doc).map(({ block }) => [block.id, block] as const));
  const toBlocks = (md: string) => markdownToBlocks(md, { existing: existing(), findPage: opts.findPage });
  const locate = (id: string | undefined) => {
    const real = realId(id);
    if (!real) return null;
    for (const { block, parent } of flattenBlocks(doc)) if (block.id === real) return { list: parent, index: parent.indexOf(block), block };
    return null;
  };
  const mark = (id?: string) => {
    result.focus ??= id;
  };
  const insertAt = (items: any[], position: Position, at?: string): boolean => {
    if (position === "end") doc.push(...items);
    else if (position === "start") doc.unshift(...items);
    else {
      const t = locate(at);
      if (!t) return false;
      if (position === "inside") (t.block.children ??= []).push(...items);
      else t.list.splice(t.index + (position === "after" ? 1 : 0), 0, ...items);
    }
    return true;
  };

  for (const c of changes) {
    switch (c.op) {
      case "insert": {
        const items = toBlocks(c.markdown);
        if (!items.length) break;
        if (!insertAt(items, c.position, c.block_id)) {
          result.skipped.push(`Couldn't find where to add text (${c.block_id}).`);
          break;
        }
        counts.added += flattenBlocks(items).length;
        mark(items[0].id);
        break;
      }
      case "update": {
        const t = locate(c.block_id);
        if (!t) {
          result.skipped.push(`Couldn't find a block to change (${c.block_id}).`);
          break;
        }
        const items = toBlocks(c.markdown);
        if (!items.length) {
          t.list.splice(t.index, 1);
          counts.removed++;
          break;
        }
        const [first, ...more] = items;
        first.id = t.block.id;
        if (!first.children?.length && t.block.children?.length) first.children = t.block.children;
        t.list.splice(t.index, 1, first, ...more);
        counts.updated++;
        counts.added += more.length;
        mark(first.id);
        break;
      }
      case "replace_text": {
        const t = locate(c.block_id);
        const md = t ? blockToMarkdown(t.block).join("\n") : "";
        const at = t ? findLoose(md, c.find) : null;
        if (!t || !at) {
          result.skipped.push(`Couldn't find “${clipText(c.find, 60)}” in the page any more.`);
          break;
        }
        const items = toBlocks(md.slice(0, at.start) + c.replace + md.slice(at.end));
        if (!items.length) break;
        const [first, ...more] = items;
        first.id = t.block.id;
        if (!first.children?.length && t.block.children?.length) first.children = t.block.children;
        t.list.splice(t.index, 1, first, ...more);
        counts.fixed++;
        mark(first.id);
        break;
      }
      case "delete": {
        let n = 0;
        for (const id of c.block_ids) {
          const t = locate(id);
          if (t) {
            t.list.splice(t.index, 1);
            n++;
          }
        }
        counts.removed += n;
        if (n < c.block_ids.length) result.skipped.push(`${plural(c.block_ids.length - n, "block")} to remove weren't found.`);
        break;
      }
      case "move": {
        const moving: any[] = [];
        for (const id of c.block_ids) {
          const t = locate(id);
          if (t) moving.push(...t.list.splice(t.index, 1));
        }
        if (!moving.length) break;
        if (!insertAt(moving, c.position, c.block_id)) {
          doc.push(...moving); // never lose what was being moved
          result.skipped.push("Couldn't find where to move the blocks, so they went to the end.");
        }
        counts.moved += moving.length;
        mark(moving[0].id);
        break;
      }
      case "replace_page": {
        if (listing.truncated) {
          result.skipped.push("The page is too long to rewrite in one go, or wasn't read in full. Ask for changes to one part at a time.");
          break;
        }
        const before = flattenBlocks(doc).filter(({ block }) => KEEP_TYPES.has(block.type)).map(({ block }) => block);
        const next = toBlocks(c.markdown);
        keepLoaded(next, before);
        const after = new Set(flattenBlocks(next).map(({ block }) => block.id));
        const kept = before.filter((b) => !after.has(b.id) && !(b.type === "subpage" && next.some((x: any) => x.type === "subpage" && x.props?.pageId === b.props?.pageId)));
        doc = [...next, ...kept];
        result.done.push("Rewrote the page");
        if (kept.length) result.done.push(`Kept ${plural(kept.length, "block")} the rewrite left out (pages, files, sketches) at the end`);
        mark(doc[0]?.id);
        break;
      }
    }
  }

  if (counts.added) result.done.push(`Added ${plural(counts.added, "block")}`);
  if (counts.updated) result.done.push(`Changed ${plural(counts.updated, "block")}`);
  if (counts.fixed) result.done.push(`Fixed ${plural(counts.fixed, "place")} in the wording`);
  if (counts.removed) result.done.push(`Removed ${plural(counts.removed, "block")}`);
  if (counts.moved) result.done.push(`Moved ${plural(counts.moved, "block")}`);
  result.blocks = doc;
  return result;
}

/**
 * Pictures and link previews a rewrite wrote back with the same address are the ones that were there,
 * so they keep their size, and a preview that was fetched isn't fetched again.
 */
function keepLoaded(next: any[], before: any[]) {
  const blocks = flattenBlocks(next).map(({ block }) => block);
  const address = (b: any) => (b.type === "embed" ? b.props?.link : b.type === "image" ? b.props?.url : null);
  const left = before.filter((b) => address(b) && !blocks.some((x) => x.id === b.id));
  for (const b of blocks) {
    const i = left.findIndex((x) => x.type === b.type && address(x) === address(b));
    if (i < 0) continue;
    const [was] = left.splice(i, 1);
    const caption = b.type === "image" && b.props.caption !== (was.props.caption || was.props.name || "") ? { caption: b.props.caption } : {};
    Object.assign(b, { id: was.id, props: { ...was.props, ...caption } });
  }
}

/** What a change does, for its icon in the card. */
export type ChangeKind = "add" | "edit" | "remove" | "move" | "restructure" | "title" | "page" | "flowchart" | "look" | "favourite" | "open" | "shape" | "connect";

/** What the short ids in an answer's changes stand for: "p3" and "s1" → the real one and its name. */
export interface Refs {
  pages: Record<string, { id: string; name: string; /** The AI didn't see all of it (too long, or never read), so it can't rewrite it. */ cut?: boolean }>;
  shapes: Record<string, { id: string; name: string }>;
}

const MERMAID = /```mermaid\s*\n([\s\S]*?)(?:```|$)/i;

/** "Client → Server → Database": the boxes of a Mermaid flowchart, in order. */
export function flowchartSummary(code: string): string {
  const seen: string[] = [];
  // A box is a node id followed by its text in [square], (round), ((circle)), ([stadium]), {diamond} or >flag].
  const box = /(?<=\w)(?:\[\[?"?([^\]"]+)"?\]\]?|\(\[?\(?"?([^)\]"]+)"?\)?\]?\)|\{\{?"?([^}"]+)"?\}\}?|>"?([^\]"]+)"?\])/g;
  for (const m of code.matchAll(box)) {
    const label = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "")
      .replace(/^\((.*)\)$/, "$1") // [(database)]
      .replace(/<br\s*\/?>/gi, " ")
      .trim();
    if (label && !seen.includes(label)) seen.push(label);
  }
  return seen.slice(0, 6).join(" → ") + (seen.length > 6 ? " → …" : "");
}

/** Markdown as one short line of plain text: no #, -, |, ** or fences. */
export function plainPreview(md: string, max = 160): string {
  const flow = MERMAID.exec(md);
  const text = md
    .replace(MERMAID, "")
    .split("\n")
    .map((l) =>
      l
        .replace(/^\s*(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s*(\[![A-Z]+\]\s*)?)/, "")
        .replace(/^\s*\|?\s*-{3,}.*$/, "")
        .replace(/^\s*```.*$/, "")
        .replace(/\s*\|\s*/g, " · ")
        .replace(/<\/?[a-z][^>]*>/gi, "")
        .replace(/(\*\*|__|~~|==|`)/g, "")
        .replace(/^\s*·\s*|\s*·\s*$/g, "")
        .trim(),
    )
    .filter(Boolean)
    .join(" · ");
  const all = [flow ? `Flowchart: ${flowchartSummary(flow[1]) || "boxes and arrows"}` : "", text].filter(Boolean).join(" · ");
  return all.length > max ? `${all.slice(0, max).trimEnd()}…` : all;
}

const hasFlowchart = (md: string) => MERMAID.test(md);

/** Characters that show nothing at all, letters among them. */
export const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;

/** A look in words: "serif font, Citrus cover". */
export function lookWords(look: LookChange): string {
  const color = { backdrop: "backdrop colour", paper: "paper colour", ink: "text colour", accent: "accent colour" } as const;
  return [
    look.style === null ? "plain style" : look.style && `${PAGE_STYLES.find((s) => s.id === look.style)?.name} style`,
    look.font === null ? "default font" : look.font && `${own(PAGE_FONTS, look.font)?.label.toLowerCase() ?? "new"} font`,
    look.cover === null ? "no cover" : look.cover && `${COVER_PRESETS.find((c) => `g:${c.id}` === look.cover)?.name} cover`,
    ...(Object.keys(color) as (keyof typeof color)[]).map((k) => (look[k] === null ? `default ${color[k]}` : look[k] && `new ${color[k]}`)),
    look.divider && `${look.divider} dividers`,
    look.wide !== undefined && (look.wide ? "wide page" : "normal width"),
  ]
    .filter(Boolean)
    .join(", ");
}

export const themeName = (t: ThemePreference) => APP_THEMES.find((x) => x.id === t)?.name ?? "Match device";

/** One line per change, for the "review before applying" card. `refs` gives pages and shapes their names. */
export function describeChange(c: Change, refs?: Refs): { label: string; preview?: string; kind: ChangeKind } {
  const ref = "page" in c ? c.page : undefined;
  const nameOf = (r: string) => `“${clipText(own(refs?.pages, r)?.name ?? r, 60)}”`;
  const shape = (r: string) => `“${clipText(own(refs?.shapes, r)?.name || (/^s\d+$/.test(r) ? "a shape" : r), 40)}”`;
  const d = describe(c, ref ? nameOf(ref) : "this page", nameOf, shape);
  // Which page, when it isn't the one on screen.
  return ref && !d.label.includes(nameOf(ref)) ? { ...d, label: `${d.label} ${/ at the (top|end)$/.test(d.label) ? "of" : "in"} ${nameOf(ref)}` } : d;
}

function describe(c: Change, page: string, nameOf: (ref: string) => string, shape: (ref: string) => string): { label: string; preview?: string; kind: ChangeKind } {
  const preview = (md: string) => plainPreview(md) || undefined;
  switch (c.op) {
    case "insert": {
      const where = c.position === "start" ? "at the top" : c.position === "end" ? "at the end" : c.position === "inside" ? "inside a block" : `${c.position} a block`;
      if (hasFlowchart(c.markdown) && !plainPreview(c.markdown.replace(MERMAID, ""))) return { label: `Add a flowchart ${where}`, preview: preview(c.markdown), kind: "flowchart" };
      return { label: `Add ${where}`, preview: preview(c.markdown), kind: hasFlowchart(c.markdown) ? "flowchart" : "add" };
    }
    case "update":
      return { label: hasFlowchart(c.markdown) ? "Turn a block into a flowchart" : "Rewrite a block", preview: preview(c.markdown), kind: hasFlowchart(c.markdown) ? "flowchart" : "edit" };
    case "replace_text":
      return { label: "Fix the wording", preview: `“${clipText(c.find, 70)}” → “${clipText(c.replace, 70)}”`, kind: "edit" };
    case "delete":
      return { label: `Remove ${plural(c.block_ids.length, "block")}`, kind: "remove" };
    case "move":
      return { label: `Move ${plural(c.block_ids.length, "block")}`, kind: "move" };
    case "replace_page":
      if (c.empties) {
        const left = preview(c.markdown.replace(INVISIBLE, ""));
        return { label: `Remove everything on ${page}`, ...(left ? { preview: `and leave only “${left}”` } : {}), kind: "remove" };
      }
      return { label: "Restructure the whole page", preview: preview(c.markdown), kind: "restructure" };
    case "set_title":
      return { label: c.page ? `Rename ${page} to “${c.title}”` : `Rename to “${c.title}”`, kind: "title" };
    case "create_page": {
      const what = c.kind === "board" ? "New whiteboard" : "New page";
      const where = !c.inside ? " inside" : c.inside.toLowerCase() === TOP ? "" : ` in ${nameOf(c.inside)}`;
      return { label: `${what}${where}: “${c.title}”`, preview: c.mermaid ? preview(`\`\`\`mermaid\n${c.mermaid}`) : c.markdown ? preview(c.markdown) : undefined, kind: c.mermaid ? "flowchart" : "page" };
    }
    case "set_icon":
      return { label: `Change the icon of ${page} to ${c.icon}`, kind: "title" };
    case "favourite":
      return { label: c.on ? `Add ${page} to favourites` : `Take ${page} out of favourites`, kind: "favourite" };
    case "move_page":
      return { label: c.inside.toLowerCase() === TOP ? `Move ${page} to the top level` : `Move ${page} into ${nameOf(c.inside)}`, kind: "move" };
    case "trash_page":
      return { label: `Put ${page} in the trash`, kind: "remove" };
    case "open_page":
      return { label: `Open ${page}`, kind: "open" };
    case "set_look":
      return { label: `Change the look of ${page}`, preview: lookWords(c.look), kind: "look" };
    case "set_theme":
      return { label: `Change Dovli's theme to ${themeName(c.theme)}`, kind: "look" };
    case "update_shape":
      return { label: c.label ? `Rename ${shape(c.shape)} to “${c.label}”` : `Colour ${shape(c.shape)} ${c.color}`, ...(c.label && c.color ? { preview: `and colour it ${c.color}` } : {}), kind: "shape" };
    case "add_shape": {
      const where = c.from && c.to ? ` between ${shape(c.from)} and ${shape(c.to)}` : c.from ? ` after ${shape(c.from)}` : c.to ? ` before ${shape(c.to)}` : "";
      return { label: `Add “${c.label}”${where}`, kind: "shape" };
    }
    case "connect":
      return { label: `Connect ${shape(c.from)} to ${shape(c.to)}`, ...(c.label ? { preview: `“${c.label}”` } : {}), kind: "connect" };
    case "delete_shapes":
      return { label: c.shapes.length === 1 ? `Remove ${shape(c.shapes[0])}` : `Remove ${plural(c.shapes.length, "shape")}`, ...(c.shapes.length > 1 ? { preview: c.shapes.map(shape).join(", ") } : {}), kind: "remove" };
    case "add_diagram":
      return { label: "Add a diagram to the board", preview: flowchartSummary(c.mermaid) || undefined, kind: "flowchart" };
    case "redraw_board":
      return { label: "Redraw the whole board", preview: flowchartSummary(c.mermaid) || undefined, kind: "restructure" };
  }
}

/** The blocks a change points at, as page block ids (for "show me where"). */
export function changeTargets(c: Change, ids: string[]): string[] {
  if ("page" in c && c.page) return []; // on another page: nothing to show on this one
  const real = (id?: string) => {
    const m = id ? /^\[?b(\d+)\]?$/i.exec(id.trim()) : null;
    return m ? ids[Number(m[1]) - 1] : undefined;
  };
  const list = c.op === "delete" || c.op === "move" ? c.block_ids : c.op === "update" || c.op === "insert" || c.op === "replace_text" ? [c.block_id] : [];
  return list.map(real).filter((x): x is string => !!x);
}

/* ---------------------------------------------------------------- streaming */

/**
 * Follows the AI's answer as it arrives, so the reply can be shown word by word. The answer is
 * JSON ({"reply": "...", "changes": [...]}): this reads the "reply" string before the JSON is
 * complete. An answer that isn't JSON at all is shown as it comes.
 */
/**
 * `count` names the key that starts each item being written: "op" for changes, "severity" for review
 * findings. `keys` are the names the reply's text may have ("say" for the whiteboard tutor).
 */
export function replyStream(count = "op", keys = "reply|message") {
  const counter = new RegExp(`"${count}"\\s*:`, "g");
  const opener = new RegExp(`"(?:${keys})"\\s*:\\s*"`);
  let buf = "";
  let start = -1; // where the reply's text begins in buf
  let plain: boolean | null = null;
  return {
    push(chunk: string): { reply: string; changes: number } {
      buf += chunk;
      if (plain === null) {
        const first = buf.trimStart()[0];
        if (first) plain = !"{[`".includes(first);
      }
      if (plain) {
        // Talk before the JSON: show the talk, never the JSON that follows it.
        const json = buf.search(/```|`{1,2}$|\{\s*("|$)/);
        const from = Math.max(0, ...[...buf.matchAll(new RegExp(opener, "g"))].map((m) => m.index));
        return { reply: (json < 0 ? buf : buf.slice(0, json)).trim(), changes: json < 0 ? 0 : (buf.slice(from).match(counter) ?? []).length };
      }
      if (start < 0) {
        const m = opener.exec(buf);
        if (m) start = m.index + m[0].length;
      }
      let reply = "";
      if (start >= 0) {
        for (let i = start; i < buf.length; i++) {
          const ch = buf[i];
          if (ch === '"') break;
          if (ch !== "\\") {
            reply += ch;
            continue;
          }
          const next = buf[i + 1];
          if (next === undefined) break; // the rest of this escape hasn't arrived yet
          if (next === "u") {
            const hex = buf.slice(i + 2, i + 6);
            if (hex.length < 4) break;
            reply += String.fromCharCode(parseInt(hex, 16) || 32);
            i += 5;
            continue;
          }
          reply += next === "n" ? "\n" : next === "t" ? "\t" : next === "r" ? "" : next;
          i += 1;
        }
      }
      return { reply, changes: (buf.match(counter) ?? []).length };
    },
  };
}

/* ---------------------------------------------------------------- question or change? */

const ASKS = /^\W*(what|why|how|who|whom|whose|when|where|which|is|are|was|were|does|do|did|explain|describe|tell me (about|why|how|what))\b/i;
// "How do I make…", "Is it possible to star this?": opens like a question, but may want it done.
const ACTS = /\b(add|insert|put|write|make|create|change|update|edit|fix|replace|delete|remove|move|rename|turn|convert|shorten|expand|improve|translate|format|organi[sz]e|split|merge|draw|star|favou?rite|open|switch|set|use|colou?r|connect|trash|apply|in the page|to the page)\b/i;

/**
 * True for a message that is plainly a question ("Why is the server step needed?"). The AI is told
 * so, which keeps its answer in the chat. It is only a hint: whatever the AI does decide to change is
 * kept, because no list of words can tell every request ("star this page", or one in Hindi).
 */
export function plainQuestion(message: string): boolean {
  const m = message.replace(/\s+/g, " ").trim();
  return ASKS.test(m) && !ACTS.test(m);
}

/** Takes the AI's internal ids out of a reply: "after block **b3**" → "after that block", "the Server box (s1)" → "the Server box". */
export function hideIds(reply: string): string {
  return reply
    .replace(/\b(blocks?)\s+\*{0,2}\[?b\d{1,5}\]?\*{0,2}((?:\s*(?:,|and)\s*\*{0,2}\[?b\d{1,5}\]?\*{0,2})*)/gi, (_, w: string, more: string) =>
      more || /s$/i.test(w) ? "those blocks" : "that block",
    )
    .replace(/\s?[[(]\*{0,2}[ps]\d{1,4}(?:\s*,\s*[ps]\d{1,4})*\*{0,2}[\])]/g, "")
    .replace(/\[b\d{1,5}\]\s?/g, "");
}

/* ---------------------------------------------------------------- document review */

export type Severity = "high" | "medium" | "low";
export type ReviewFocus = "full" | "grammar" | "clarity" | "structure" | "tone";

export interface Finding {
  severity: Severity;
  /** A few words: "Passive, vague opening". */
  title: string;
  /** Why it matters, in a sentence. */
  why: string;
  /** The exact words in the page it's about. */
  quote?: string;
  /** Its fix: an index into the turn's changes. Advice only has no fix. */
  change?: number;
}

export interface Review {
  focus: ReviewFocus;
  /** 1–10, how ready the page is for its reader. */
  score?: number;
  findings: Finding[];
}

/** The kinds of review, with the message the person sees in the chat. */
export const REVIEWS: Record<ReviewFocus, { label: string; ask: string }> = {
  full: { label: "Document review", ask: "Review this page" },
  grammar: { label: "Spelling and grammar", ask: "Check the spelling and grammar" },
  clarity: { label: "Clarity", ask: "What's hard to follow in this page?" },
  structure: { label: "Structure", ask: "Give me feedback on the structure" },
  tone: { label: "Tone of voice", ask: "Check the tone of this page" },
};

const SEVERITIES: Severity[] = ["high", "medium", "low"];
const MAX_FINDINGS = 20;

/**
 * Read a document review: { reply (the verdict), score, findings: [{ severity, title, why, quote, fix }] }.
 * Each fix is a change like any other, so the person can tick the ones they want and apply them in
 * one step. Findings are sorted most serious first. Falls back to a normal reply when it isn't a review.
 */
export function parseReview(raw: string, focus: ReviewFocus): { reply: string; changes: Change[]; review: Review } {
  for (const v of jsonCandidates(raw)) {
    const o: any = Array.isArray(v) ? v.find((x) => x && typeof x === "object" && Array.isArray(x.findings)) : v;
    if (!o || typeof o !== "object" || !Array.isArray(o.findings)) continue;
    const changes: Change[] = [];
    const findings: Finding[] = [];
    for (const f of o.findings.slice(0, MAX_FINDINGS)) {
      if (!f || typeof f !== "object") continue;
      const title = typeof f.title === "string" ? f.title.trim().slice(0, 120) : "";
      const why = typeof f.why === "string" ? f.why.trim().slice(0, 400) : "";
      if (!title && !why) continue;
      const fix = cleanChange(f.fix ?? f.change);
      const quote = typeof f.quote === "string" && f.quote.trim() ? f.quote.trim().slice(0, 300) : fix?.op === "replace_text" ? fix.find : undefined;
      const finding: Finding = { severity: SEVERITIES.includes(f.severity) ? f.severity : "medium", title: title || clipText(why, 60), why, ...(quote ? { quote } : {}) };
      if (fix) finding.change = changes.push(fix) - 1;
      findings.push(finding);
    }
    findings.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
    const n = Math.round(Number(o.score));
    const reply = typeof o.reply === "string" && o.reply.trim() ? o.reply.trim() : findings.length ? "Here's what I'd improve." : "This page reads well. Nothing important to fix.";
    return { reply, changes, review: { focus, ...(n >= 1 && n <= 10 ? { score: n } : {}), findings } };
  }
  const plain = parseReply(raw);
  return { ...plain, review: { focus, findings: [] } };
}

/* ---------------------------------------------------------------- text diagrams */

export interface TextDiagram {
  /** The code block holding it. */
  id: string;
  /** mermaid: Dovli can draw it straight away. text: arrows drawn with characters; the AI redraws it. */
  kind: "mermaid" | "text";
  code: string;
}

const inlineText = (content: unknown): string =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((c: any) => (typeof c?.text === "string" ? c.text : "")).join("") : "";

const PLAIN_LANGS = new Set(["", "text", "plaintext", "plain", "txt", "ascii", "diagram", "flow", "flowchart", "none"]);
const ARROW_LINE = /[▼▲►◄▶◀↓↑→←⇒⇓]|-->|->|=>|<-|──|^\s*[|│┃]\s*(\S.*)?$|^\s*v\s*$|[┌┐└┘├┤┬┴]/;
const MERMAID_START = /^\s*(flowchart|graph)\s+(TD|TB|LR|RL|BT)\b|^\s*(sequenceDiagram|stateDiagram|classDiagram)\b/;

/** Code blocks that hold a diagram drawn with text (arrows and boxes), or Mermaid that isn't drawn yet. */
export function findTextDiagrams(blocks: any[] | undefined): TextDiagram[] {
  const out: TextDiagram[] = [];
  for (const { block } of flattenBlocks(blocks ?? [])) {
    if (block?.type !== "codeBlock") continue;
    const code = inlineText(block.content).replace(/\s+$/, "");
    if (!code.trim()) continue;
    const lang = String(block.props?.language ?? "").toLowerCase();
    if (lang === "mermaid" || MERMAID_START.test(code)) {
      out.push({ id: block.id, kind: "mermaid", code });
      continue;
    }
    if (!PLAIN_LANGS.has(lang)) continue; // real code: an arrow there is just code
    const lines = code.split("\n").filter((l) => l.trim());
    const arrows = lines.filter((l) => ARROW_LINE.test(l)).length;
    const words = lines.filter((l) => /[A-Za-zऀ-ॿ]{2,}/.test(l)).length;
    if (lines.length >= 3 && arrows >= 2 && words >= 2) out.push({ id: block.id, kind: "text", code });
  }
  return out;
}
