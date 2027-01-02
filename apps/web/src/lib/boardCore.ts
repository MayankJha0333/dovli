// What the assistant can see and change on a whiteboard, with no Excalidraw, React or editor in it
// (tested in boardCore.test.ts).
//
//   boardListing   the board as numbered shapes for the AI to read: [s1] box "Server" (blue),
//                  [s4] arrow s1 -> s2 "asks". The same idea as a page's [b1] blocks.
//   editBoard      the AI's changes on a copy of the board's shapes: relabel, recolour, add a box
//                  beside another, connect two, remove some, add a diagram, or redraw it all.
//
// The AI says what to change, never where: this file places new shapes in free space near the one
// they belong to. A shape that wasn't asked about keeps its place, size and look.

import { own } from "@dovli/core";
import type { Change } from "./assistantCore";
import { TONES } from "./tutorIcons";
import { FONT, estimate, nextOrigin, wrap, type Measure } from "./tutorLayout";

export type BoardChange = Extract<Change, { op: "update_shape" | "add_shape" | "connect" | "delete_shapes" | "add_diagram" | "redraw_board" }>;
export type Side = "right" | "below" | "left" | "above";
export type ShapeKind = "box" | "diamond" | "ellipse" | "text";

/* ---------------------------------------------------------------- colours */

/** The colours a shape can be given by name: the same soft fills the whiteboard's own answers use. */
export const SHAPE_COLORS: Record<string, { fill: string; edge: string; line: string }> = {
  ...Object.fromEntries(Object.entries(TONES).map(([name, t]) => [name, { fill: t.tint, edge: t.edge, line: t.line }])),
  red: { fill: "#ffe3e3", edge: "#ffa8a8", line: "#e03131" },
};
const COLOR_WORDS: Record<string, string> = { purple: "violet", lavender: "violet", grey: "gray", amber: "orange", gold: "yellow", cyan: "teal", turquoise: "teal", crimson: "red", rose: "pink", lime: "green" };
const HEX = /^#[0-9a-f]{6}$/i;

/** A colour the AI named, as one of ours, a #rrggbb, or "none". Null when it isn't a colour. */
export function cleanColor(v: unknown): string | null {
  const c = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (HEX.test(c)) return c;
  if (c === "none" || c === "white" || c === "transparent") return "none";
  const words = c.split(/[\s-]+/);
  for (const w of [c, ...words.reverse()]) {
    const name = own(COLOR_WORDS, w) ?? w;
    if (own(SHAPE_COLORS, name)) return name;
  }
  return null;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function colorName(hex: unknown, part: "fill" | "line"): string {
  if (typeof hex !== "string" || !HEX.test(hex)) return "";
  const [r, g, b] = rgb(hex);
  // White, black and the greys of a plain outline say nothing worth telling the AI.
  if (Math.max(r, g, b) - Math.min(r, g, b) < 14) return "";
  let best = "";
  let least = Infinity;
  for (const [name, tone] of Object.entries(SHAPE_COLORS)) {
    for (const against of part === "fill" ? [tone.fill, tone.edge, tone.line] : [tone.line, tone.edge]) {
      const d = rgb(against).reduce((sum, v, i) => sum + (v - [r, g, b][i]) ** 2, 0);
      if (d < least) [best, least] = [name, d];
    }
  }
  return best;
}

/* ---------------------------------------------------------------- reading a board */

const KIND: Record<string, ShapeKind> = { rectangle: "box", diamond: "diamond", ellipse: "ellipse", text: "text" };
const oneLine = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim();
const live = (els: readonly any[]) => els.filter((e) => e && !e.isDeleted);

/** The words on a shape or arrow: its own, or those of the text that sits in it. */
function labelOf(els: readonly any[], e: any): string {
  if (e.type === "text") return oneLine(e.originalText ?? e.text);
  const t = els.find((x) => x.type === "text" && x.containerId === e.id && !x.isDeleted);
  return t ? oneLine(t.originalText ?? t.text) : "";
}

export interface BoardListing {
  text: string;
  /** Real shape ids, in listing order: [s1] is ids[0]. */
  ids: string[];
  /** What each one says, for showing a change to the person. */
  labels: string[];
  truncated: boolean;
}

export const MAX_BOARD = 8_000; // characters

/** The shapes on a board, top to bottom, then the arrows between them. `start` carries on the numbering from another board. */
export function boardListing(elements: readonly any[] | undefined, start = 0, maxChars = MAX_BOARD): BoardListing {
  const els = live(elements ?? []);
  const joined = new Set(els.filter((e) => e.type === "arrow").flatMap((a) => [a.startBinding?.elementId, a.endBinding?.elementId]));
  const shapes = els
    // Words inside a shape are its label. A shape with no words and no arrow is decoration (a card behind some text).
    .filter((e) => KIND[e.type] && !(e.type === "text" && e.containerId) && (e.type !== "text" || labelOf(els, e)) && (e.type === "text" || labelOf(els, e) || joined.has(e.id) || !e.groupIds?.length))
    .sort((a, b) => Math.round((a.y - b.y) / 40) || a.x - b.x);
  const arrows = els.filter((e) => e.type === "arrow");
  const out: string[] = [];
  const ids: string[] = [];
  const labels: string[] = [];
  let size = 0;
  let truncated = false;
  const add = (line: string, id: string, label: string) => {
    if (truncated || size + line.length > maxChars) return void (truncated = true);
    out.push(`[s${start + ids.length + 1}] ${line}`);
    size += line.length + 7;
    ids.push(id);
    labels.push(label);
  };
  const quote = (t: string) => `"${t.replace(/"/g, "'").slice(0, 160)}"`;
  for (const e of shapes) {
    const label = labelOf(els, e);
    const color = e.type === "text" ? colorName(e.strokeColor, "line") : colorName(e.backgroundColor, "fill") || colorName(e.strokeColor, "line");
    add(`${KIND[e.type]} ${label ? quote(label) : "(no words)"}${color ? ` (${color})` : ""}`, e.id, label);
  }
  const short = (id?: string) => {
    const i = id ? ids.indexOf(id) : -1;
    return i >= 0 ? `s${start + i + 1}` : "(nothing)";
  };
  for (const a of arrows) {
    const label = labelOf(els, a);
    add(`arrow ${short(a.startBinding?.elementId)} -> ${short(a.endBinding?.elementId)}${label ? ` ${quote(label)}` : ""}`, a.id, label || "an arrow");
  }
  const drawn = els.filter((e) => e.type === "freedraw").length;
  if (drawn) out.push(`(Also ${drawn} hand-drawn ${drawn === 1 ? "line" : "lines"}, which you can't read.)`);
  return { text: out.join("\n"), ids, labels, truncated };
}

/* ---------------------------------------------------------------- changing a board */

/** A diagram drawn from Mermaid as real shapes (the app does this part: it needs Excalidraw). */
export type DrawnDiagram = { elements: any[]; files?: Record<string, any> } | null;

export interface BoardEdit {
  /** Every shape, the removed ones marked isDeleted. */
  elements: any[];
  files: Record<string, any>;
  done: string[];
  skipped: string[];
  /** The shapes that changed, to bring into view. */
  focus: string[];
}

interface Opts {
  /** A short id ("s3") as the real one, or undefined. */
  shape: (ref: string) => string | undefined;
  uid: () => string;
  measure?: Measure;
  diagram?: (mermaid: string) => DrawnDiagram;
}

const PAD = 5; // Excalidraw's space between a shape's edge and its words
const GAP = { right: 104, left: 104, below: 72, above: 72 } as const;
const AIR = 8;
const clip = (t: string, n = 40) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);
const rand = () => Math.floor(Math.random() * 2 ** 31);

/** Everything a real Excalidraw shape has, so it can be put straight on a board. */
const fresh = (id: string, type: string, x: number, y: number, width: number, height: number, look: Record<string, unknown>) => ({
  id, type, x, y, width, height,
  angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 100,
  groupIds: [], frameId: null, index: null, roundness: null, seed: rand(), version: 1, versionNonce: rand(), isDeleted: false, boundElements: null, updated: Date.now(), link: null, locked: false,
  ...look,
});

/** How wide and tall the words inside a shape can be. */
function room(c: any) {
  const part = c.type === "ellipse" ? Math.SQRT2 / 2 : c.type === "diamond" ? 0.5 : 1;
  return { width: Math.max(20, c.width * part - PAD * 2), height: c.height * part - PAD * 2, part };
}

const boxOf = (e: any) => {
  const xs = Array.isArray(e.points) ? e.points.map((p: number[]) => e.x + p[0]) : [e.x, e.x + e.width];
  const ys = Array.isArray(e.points) ? e.points.map((p: number[]) => e.y + p[1]) : [e.y, e.y + e.height];
  return { x: Math.min(...xs), y: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
};

/** Points along a straight line, close enough together that no shape slips between them. */
function between([ax, ay]: number[], [bx, by]: number[]): number[][] {
  const steps = Math.min(200, Math.ceil(Math.hypot(bx - ax, by - ay) / 12));
  return Array.from({ length: steps + 1 }, (_, i) => [ax + ((bx - ax) * i) / (steps || 1), ay + ((by - ay) * i) / (steps || 1)]);
}

export function editBoard(elements: readonly any[] | undefined, changes: BoardChange[], { shape, uid, measure = estimate, diagram }: Opts): BoardEdit {
  let els: any[] = [...(elements ?? [])];
  const out: BoardEdit = { elements: els, files: {}, done: [], skipped: [], focus: [] };
  const added = new Map<string, string>(); // what a shape added here says → its id

  const at = (id: string | undefined) => (id ? els.find((e) => e.id === id && !e.isDeleted) : undefined);
  const edit = (id: string, patch: Record<string, unknown>) => {
    els = els.map((e) => (e.id === id ? { ...e, ...patch, version: (e.version ?? 0) + 1, versionNonce: rand(), updated: Date.now() } : e));
  };
  /** A shape the AI named: by its number, or by its words when it was added in this same answer (or only one shape says that). */
  const find = (ref: string | undefined): any => {
    if (!ref) return undefined;
    const byId = at(shape(ref));
    if (byId) return byId;
    const words = oneLine(ref).toLowerCase();
    const mine = at(added.get(words));
    if (mine) return mine;
    const same = els.filter((e) => !e.isDeleted && KIND[e.type] && !(e.type === "text" && e.containerId) && labelOf(els, e).toLowerCase() === words);
    return same.length === 1 ? same[0] : undefined;
  };
  const missing = (ref: string | undefined) => void out.skipped.push(`Couldn't find “${clip(ref ?? "that shape")}” on the board.`);
  const textIn = (id: string) => els.find((e) => e.type === "text" && e.containerId === id && !e.isDeleted);

  /** Lines, size and place of a shape's words. Grows the shape downwards only when they can't fit. */
  const fit = (c: any, t: any, words: string) => {
    if (c.type === "arrow") {
      const ends = boxOf(c);
      const lines = wrap(words, 180, t.fontSize, t.fontFamily, measure);
      const width = Math.ceil(Math.max(...lines.map((l) => measure(l, t.fontSize, t.fontFamily))));
      const height = lines.length * t.fontSize * (t.lineHeight ?? 1.25);
      return { grow: null, patch: { text: lines.join("\n"), originalText: words, width, height, x: (ends.x + ends.r) / 2 - width / 2, y: (ends.y + ends.b) / 2 - height / 2 } };
    }
    const space = room(c);
    const lines = wrap(words, space.width, t.fontSize, t.fontFamily, measure);
    const width = Math.ceil(Math.max(...lines.map((l) => measure(l, t.fontSize, t.fontFamily))));
    const height = lines.length * t.fontSize * (t.lineHeight ?? 1.25);
    const tall = height > space.height ? Math.ceil((height + PAD * 2) / space.part) : c.height;
    const insetX = (c.width - space.width) / 2;
    const insetY = (tall - (tall * space.part - PAD * 2)) / 2;
    const x = t.textAlign === "left" ? c.x + insetX : t.textAlign === "right" ? c.x + c.width - insetX - width : c.x + (c.width - width) / 2;
    const y = t.verticalAlign === "top" ? c.y + insetY : t.verticalAlign === "bottom" ? c.y + tall - insetY - height : c.y + (tall - height) / 2;
    return { grow: tall === c.height ? null : tall, patch: { text: lines.join("\n"), originalText: words, width, height, x, y } };
  };

  /** Write on a shape or arrow. Words that are new to it look like `like`'s. */
  const relabel = (e: any, words: string, like: any = els.find((x) => x.type === "text" && x.containerId && !x.isDeleted)) => {
    if (e.type === "text") {
      // Free text keeps its top left corner, and the width it was wrapped to.
      const size = e.fontSize ?? 20;
      const lines = e.autoResize === false ? wrap(words, e.width, size, e.fontFamily, measure) : [words];
      return edit(e.id, { text: lines.join("\n"), originalText: words, width: e.autoResize === false ? e.width : Math.ceil(measure(words, size, e.fontFamily)), height: lines.length * size * (e.lineHeight ?? 1.25) });
    }
    let t = textIn(e.id);
    if (!t) {
      t = fresh(uid(), "text", 0, 0, 0, 0, {
        text: "", originalText: "", fontSize: e.type === "arrow" ? 14 : (like?.fontSize ?? 16), fontFamily: like?.fontFamily ?? FONT.sans, strokeColor: e.type === "arrow" ? "#495057" : (like?.strokeColor ?? "#1e1e1e"),
        textAlign: "center", verticalAlign: "middle", containerId: e.id, autoResize: true, lineHeight: 1.25, groupIds: e.groupIds ?? [], frameId: e.frameId ?? null,
      });
      els = [...els, t];
      edit(e.id, { boundElements: [...(e.boundElements ?? []), { type: "text", id: t.id }] });
    }
    const { grow, patch } = fit(e, t, words);
    if (grow) edit(e.id, { height: grow });
    edit(t.id, patch);
  };

  const recolor = (e: any, color: string) => {
    const tone = SHAPE_COLORS[color];
    if (e.type === "text" || e.type === "arrow") return edit(e.id, { strokeColor: color === "none" ? "#1e1e1e" : (tone?.line ?? color) });
    edit(e.id, color === "none" ? { backgroundColor: "transparent", strokeColor: "#1e1e1e" } : tone ? { backgroundColor: tone.fill, strokeColor: tone.edge, fillStyle: "solid" } : { backgroundColor: color, fillStyle: "solid" });
  };

  const arrowsOf = (id: string) => els.filter((e) => e.type === "arrow" && !e.isDeleted && (e.startBinding?.elementId === id || e.endBinding?.elementId === id));

  /** Which way this board runs, from the arrows already on it. */
  const flow = (from: any): Side => {
    const near = arrowsOf(from.id);
    const arrows = near.length ? near : els.filter((e) => e.type === "arrow" && !e.isDeleted);
    const sum = arrows.reduce((n, a) => n + Math.abs(a.width ?? 0) - Math.abs(a.height ?? 0), 0);
    return arrows.length && sum < 0 ? "below" : "right";
  };

  /** Free space for a w × h shape: on the side asked for, sliding along it, then on the other sides. */
  const place = (from: any, to: any, w: number, h: number, side: Side | undefined): { x: number; y: number } => {
    const around = live(els).filter((e) => e.type !== "arrow" && !e.containerId).map((e) => ({ ...boxOf(e), id: e.id }));
    const inside = (b: { x: number; y: number; r: number; b: number }, air: number) => ([px, py]: number[]) => px > b.x - air && px < b.r + air && py > b.y - air && py < b.b + air;
    // Arrows take space too: a box must not land on one. (The one it replaces, between two, doesn't count.)
    const lines = live(els)
      .filter((e) => e.type === "arrow" && !(from && to && e.startBinding?.elementId === from.id && e.endBinding?.elementId === to.id))
      .flatMap((a) => (a.points ?? []).slice(1).flatMap((p: number[], i: number) => between([a.x + a.points[i][0], a.y + a.points[i][1]], [a.x + p[0], a.y + p[1]])));
    const clear = (x: number, y: number) => {
      const me = { x, y, r: x + w, b: y + h };
      if (around.some((t) => x < t.r + 20 && me.r > t.x - 20 && y < t.b + 20 && me.b > t.y - 20) || lines.some(inside(me, 10))) return false;
      // Nor may its own arrow run through something else on the way.
      const way = between([from.x + from.width / 2, from.y + from.height / 2], [x + w / 2, y + h / 2]);
      const home = boxOf(from);
      return !around.some((t) => t.id !== from.id && !(t.x >= home.x && t.y >= home.y && t.r <= home.r && t.b <= home.b) && way.some(inside(t, 0)));
    };
    if (from && to && !side) {
      // Between two: in the gap if there's room, else just beside the middle of it.
      const mx = (from.x + from.width / 2 + to.x + to.width / 2) / 2 - w / 2;
      const my = (from.y + from.height / 2 + to.y + to.height / 2) / 2 - h / 2;
      if (clear(mx, my)) return { x: mx, y: my };
      const level = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
      for (let k = 1; k <= 6; k++) for (const s of [1, -1]) {
        const p = level ? { x: mx, y: my + s * k * (h / 2 + 30) } : { x: mx + s * k * (w / 2 + 40), y: my };
        if (clear(p.x, p.y)) return p;
      }
    }
    const first = side ?? flow(from);
    const sides = [first, ...(["right", "below", "left", "above"] as Side[]).filter((s) => s !== first)];
    const cx = from.x + from.width / 2 - w / 2;
    const cy = from.y + from.height / 2 - h / 2;
    for (const s of sides) {
      for (const k of [0, 1, -1, 2, -2, 3, -3]) {
        const x = s === "right" ? from.x + from.width + GAP.right : s === "left" ? from.x - GAP.left - w : cx + k * (w + 40);
        const y = s === "below" ? from.y + from.height + GAP.below : s === "above" ? from.y - GAP.above - h : cy + k * (h + 30);
        if (clear(x, y)) return { x, y };
      }
    }
    return nextOrigin(els, null);
  };

  /** An arrow between two shapes, edge to edge and tied to both, so it follows when one is moved. */
  const join = (from: any, to: any, words?: string) => {
    const c = (e: any) => [e.x + e.width / 2, e.y + e.height / 2];
    const edge = (e: any, [tx, ty]: number[]) => {
      const [x, y] = c(e);
      const [dx, dy] = [tx - x, ty - y];
      const t = Math.min(dx ? (e.width / 2 + AIR) / Math.abs(dx) : Infinity, dy ? (e.height / 2 + AIR) / Math.abs(dy) : Infinity);
      return [x + dx * t, y + dy * t];
    };
    let a = edge(from, c(to));
    let b = edge(to, c(from));
    // An arrow already runs the other way: slide this one aside so both show.
    if (arrowsOf(from.id).some((e) => e.startBinding?.elementId === to.id && e.endBinding?.elementId === from.id)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const off = [(-(b[1] - a[1]) / len) * 18, ((b[0] - a[0]) / len) * 18];
      a = [a[0] + off[0], a[1] + off[1]];
      b = [b[0] + off[0], b[1] + off[1]];
    }
    const like = els.find((e) => e.type === "arrow" && !e.isDeleted);
    const bind = (id: string) => ({ elementId: id, focus: 0, gap: AIR, fixedPoint: null });
    const arrow = fresh(uid(), "arrow", a[0], a[1], Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), {
      strokeColor: like?.strokeColor ?? "#868e96", strokeWidth: like?.strokeWidth ?? 1.5, strokeStyle: like?.strokeStyle ?? "solid", roughness: like?.roughness ?? 0,
      points: [[0, 0], [b[0] - a[0], b[1] - a[1]]], lastCommittedPoint: null, startBinding: bind(from.id), endBinding: bind(to.id),
      startArrowhead: null, endArrowhead: like?.endArrowhead ?? "triangle", elbowed: false, frameId: from.frameId ?? null,
    });
    els = [...els, arrow];
    for (const e of [from, to]) edit(e.id, { boundElements: [...(at(e.id).boundElements ?? []), { type: "arrow", id: arrow.id }] });
    if (words) relabel(at(arrow.id), words);
    return arrow.id;
  };

  const remove = (ids: Iterable<string>) => {
    const gone = new Set(ids);
    for (const e of els) if (!e.isDeleted && e.containerId && gone.has(e.containerId)) gone.add(e.id);
    for (const e of live(els)) {
      if (gone.has(e.id)) edit(e.id, { isDeleted: true });
      else if (e.boundElements?.some((b: any) => gone.has(b.id))) edit(e.id, { boundElements: e.boundElements.filter((b: any) => !gone.has(b.id)) });
    }
  };

  /** Put a drawn diagram under everything already there. */
  const drop = (code: string): boolean => {
    const drawn = diagram?.(code);
    if (!drawn?.elements.length) return false;
    const free = nextOrigin(els, null);
    const own = nextOrigin(drawn.elements, null); // its left edge
    const top = Math.min(...drawn.elements.map((e) => boxOf(e).y));
    const made = drawn.elements.map((e) => ({ ...e, x: e.x + free.x - own.x, y: e.y + free.y - top, index: null }));
    els = [...els, ...made];
    Object.assign(out.files, drawn.files ?? {});
    out.focus.push(...made.map((e) => e.id));
    return true;
  };

  for (const c of changes) {
    switch (c.op) {
      case "update_shape": {
        const e = find(c.shape);
        if (!e) {
          missing(c.shape);
          break;
        }
        const was = labelOf(els, e);
        if (c.label !== undefined && c.label !== was) {
          relabel(e, c.label);
          out.done.push(was ? `Renamed “${clip(was)}” to “${clip(c.label)}”` : `Wrote “${clip(c.label)}” on ${e.type === "arrow" ? "an arrow" : "a shape"}`);
        }
        if (c.color) {
          recolor(at(e.id), c.color);
          out.done.push(`Coloured “${clip(c.label ?? (was || "a shape"))}” ${c.color === "none" ? "plain" : c.color}`);
        }
        out.focus.push(e.id);
        break;
      }
      case "add_shape": {
        const from = find(c.from);
        const to = find(c.to);
        if (c.from && !from) missing(c.from);
        if (c.to && !to) missing(c.to);
        const near = from ?? to;
        // It looks like the shape it's added beside.
        const like = near && near.type !== "text" ? near : live(els).find((e) => e.type === "rectangle" && textIn(e.id));
        const type = c.kind === "diamond" ? "diamond" : c.kind === "ellipse" ? "ellipse" : c.kind === "text" ? "text" : "rectangle";
        const text = like ? textIn(like.id) : undefined;
        const w = type === "text" ? Math.ceil(measure(c.label, 20, FONT.sans)) : Math.max(like && like.type === type ? like.width : 0, type === "diamond" ? 190 : 150);
        const h = type === "text" ? 25 : type === "diamond" ? 110 : like?.type === type ? Math.min(like.height, 120) : 72;
        const spot = near ? place(near, from && to ? to : undefined, w, h, c.side ?? (from ? undefined : flow(near) === "right" ? "left" : "above")) : nextOrigin(els, null);
        const id = uid();
        els = [
          ...els,
          fresh(id, type, Math.round(spot.x), Math.round(spot.y), w, h, {
            frameId: near?.frameId ?? null,
            ...(type === "text"
              ? { text: c.label, originalText: c.label, fontSize: 20, fontFamily: text?.fontFamily ?? FONT.sans, textAlign: "left", verticalAlign: "top", containerId: null, autoResize: true, lineHeight: 1.25 }
              : { roundness: { type: type === "rectangle" ? 3 : 2 }, ...(like ? { strokeColor: like.strokeColor, backgroundColor: like.backgroundColor, fillStyle: like.fillStyle, strokeWidth: like.strokeWidth, strokeStyle: like.strokeStyle, roughness: like.roughness } : {}) }),
          }),
        ];
        if (type !== "text") relabel(at(id), c.label, text);
        if (c.color) recolor(at(id), c.color);
        added.set(c.label.toLowerCase(), id);
        // Put between two that were joined: the arrow now goes through it, and keeps its words.
        const direct = from && to ? arrowsOf(from.id).find((a) => a.startBinding?.elementId === from.id && a.endBinding?.elementId === to.id) : undefined;
        const words = c.arrow_label ?? (direct ? labelOf(els, direct) || undefined : undefined);
        if (direct) remove([direct.id]);
        if (from) join(at(from.id), at(id), words);
        if (to) join(at(id), at(to.id), from ? undefined : c.arrow_label);
        const where = from && to ? ` between “${clip(labelOf(els, from) || "a shape")}” and “${clip(labelOf(els, to) || "a shape")}”` : near ? ` ${from ? "after" : "before"} “${clip(labelOf(els, near) || "a shape")}”` : "";
        out.done.push(`Added “${clip(c.label)}”${where}`);
        out.focus.push(id);
        break;
      }
      case "connect": {
        const from = find(c.from);
        const to = find(c.to);
        if (!from || !to || from.id === to.id || from.type === "arrow" || to.type === "arrow") {
          missing(!from ? c.from : c.to);
          break;
        }
        const names = `“${clip(labelOf(els, from) || "a shape")}” to “${clip(labelOf(els, to) || "a shape")}”`;
        const have = arrowsOf(from.id).find((a) => a.startBinding?.elementId === from.id && a.endBinding?.elementId === to.id);
        if (have) {
          if (c.label) relabel(have, c.label);
          out.done.push(c.label ? `Labelled the arrow from ${names}` : `${names} were already connected`);
          out.focus.push(have.id);
          break;
        }
        out.focus.push(join(from, to, c.label));
        out.done.push(`Connected ${names}`);
        break;
      }
      case "delete_shapes": {
        const gone = new Set<string>();
        const names: string[] = [];
        for (const ref of c.shapes) {
          const e = find(ref);
          if (!e) {
            missing(ref);
            continue;
          }
          gone.add(e.id);
          if (e.type !== "arrow") names.push(labelOf(els, e) || "a shape");
          // Its picture and card go with it, unless the group holds other things that have words.
          const group = e.groupIds?.[0];
          const mates = group ? live(els).filter((x) => x.groupIds?.[0] === group && x.id !== e.id && x.containerId !== e.id) : [];
          if (!mates.some((m) => labelOf(els, m))) mates.forEach((m) => gone.add(m.id));
        }
        // An arrow to nothing makes no sense: those go too.
        let arrows = [...gone].filter((id) => at(id)?.type === "arrow").length;
        for (const id of [...gone]) for (const a of arrowsOf(id)) if (!gone.has(a.id)) {
          gone.add(a.id);
          arrows++;
        }
        if (!gone.size) break;
        remove(gone);
        const what = [...names.slice(0, 4).map((n) => `“${clip(n)}”`), ...(names.length > 4 ? [`${names.length - 4} more`] : []), ...(arrows ? [`${arrows} ${arrows === 1 ? "arrow" : "arrows"}`] : [])];
        out.done.push(`Removed ${what.join(", ").replace(/, ([^,]*)$/, " and $1")}`);
        break;
      }
      case "add_diagram":
        if (drop(c.mermaid)) out.done.push("Added a diagram");
        else out.skipped.push("That diagram couldn't be drawn.");
        break;
      case "redraw_board": {
        const before = els;
        // What the AI can't read stays: pictures the person added, and what they drew by hand.
        const keep = (e: any) => ["freedraw", "image", "embeddable", "iframe"].includes(e.type) && !e.customData?.tutor;
        remove(live(els).filter((e) => !keep(e)).map((e) => e.id));
        if (drop(c.mermaid)) {
          out.done.push("Redrew the board");
          if (live(before).some(keep)) out.done.push("Kept your own pictures and hand drawing above it");
        } else {
          els = before; // never an empty board because a diagram was wrong
          out.skipped.push("The new diagram couldn't be drawn, so the board is as it was.");
        }
        break;
      }
    }
  }
  out.elements = els;
  return out;
}

/* ---------------------------------------------------------------- taking it back */

const PLACE = ["x", "y", "width", "height"];
const LOOK = [
  "type", "angle", "text", "fontSize", "fontFamily", "textAlign", "containerId",
  "strokeColor", "backgroundColor", "fillStyle", "strokeWidth", "strokeStyle", "roughness", "opacity", "startArrowhead", "endArrowhead", "link",
];
const near = (a: unknown, b: unknown, by: number) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < by : (a ?? null) === (b ?? null));
/** What's attached to a shape (arrows, its words). Leaves out what isn't on the board any more: the board tidies those away by itself. */
const attached = (e: any, there: Map<string, any>) => (e.boundElements ?? []).map((x: any) => x.id).filter((id: string) => there.has(id)).sort().join(" ");
/** What a shape is part of: its groups, from the inside out, and its frame (one that's gone holds nothing). */
const within = (e: any, there: Map<string, any>) => {
  const frame = there.get(e.frameId);
  return [...(e.groupIds ?? []), "in", frame && !frame.isDeleted ? e.frameId : ""].join(" ");
};
/** Whether two versions of a shape are the same to a person (a removed shape is the same as none). `there`: every shape now on the board. */
const alike = (a: any, b: any, there: Map<string, any>) => {
  const gone = (e: any) => !e || !!e.isDeleted;
  if (gone(a) || gone(b)) return gone(a) && gone(b);
  const flat = (e: any): number[] => (Array.isArray(e.points) ? e.points.flat() : []);
  return (
    PLACE.every((k) => near(a[k], b[k], 1)) &&
    LOOK.every((k) => near(a[k], b[k], 0.01)) &&
    !!a.locked === !!b.locked &&
    attached(a, there) === attached(b, there) &&
    within(a, there) === within(b, there) &&
    ["startBinding", "endBinding"].every((k) => a[k]?.elementId === b[k]?.elementId) &&
    flat(a).length === flat(b).length &&
    flat(a).every((n, i) => near(n, flat(b)[i], 1))
  );
};

/** The shapes an edit touched, before and after. An undefined `before` is a shape that was added. */
export type Touched = { id: string; before?: any; after?: any }[];
export function touchedShapes(before: readonly any[], after: readonly any[]): Touched {
  const old = new Map(before.map((e) => [e.id, e]));
  const now = new Map(after.map((e) => [e.id, e]));
  return [...new Set([...old.keys(), ...now.keys()])].filter((id) => old.get(id) !== now.get(id)).map((id) => ({ id, before: old.get(id), after: now.get(id) }));
}

/** The board with an edit taken back and everything drawn since kept. Null when a shape the edit touched has been changed again. */
export function untouchBoard(elements: readonly any[], touched: Touched): any[] | null {
  const now = new Map(elements.map((e) => [e.id, e]));
  if (touched.some((t) => !alike(now.get(t.id), t.after, now))) return null;
  const back = new Map(touched.map((t) => [t.id, t]));
  // Words written since in a shape that would go: they'd be left with nothing around them.
  if (elements.some((e) => !e.isDeleted && e.containerId && !back.has(e.id) && back.has(e.containerId) && !back.get(e.containerId)!.before)) return null;
  const version = (id: string) => ({ version: Math.max(now.get(id)?.version ?? 0, back.get(id)?.before?.version ?? 0) + 1, versionNonce: rand() });
  const out = elements.map((e) => {
    const t = back.get(e.id);
    return !t ? e : t.before ? { ...t.before, ...version(e.id) } : { ...e, isDeleted: true, ...version(e.id) };
  });
  // Removed ones may be gone from the list altogether (a board saved and opened again).
  for (const t of touched) if (t.before && !now.has(t.id)) out.push({ ...t.before, ...version(t.id) });
  return out;
}
