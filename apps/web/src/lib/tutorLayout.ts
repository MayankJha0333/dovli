// Where a lesson step goes on the board (tested in tutorLayout.test.ts). The AI says what to draw;
// this file decides every position and size, so nothing overlaps and every step looks the same.
//
// A step becomes one "section":
//
//   STEP 2
//   How a short link is made                      ← the heading
//   A note, a list, a key point…   │   a table and / or a diagram with icons
//   (left column)                  │   (right column, or under the heading when there's no text)
//
// What comes out are Excalidraw "skeletons" (plain shapes, text and arrows); the whiteboard turns
// them into real, editable shapes. Each one carries the order it should appear in (its "batch"), so
// the board can draw the step bit by bit.

import { iconDataUrl, iconFileId, iconTone, TONES } from "./tutorIcons";
import type { DiagramLink, DiagramNode, DrawItem } from "./tutorCore";

export type Skeleton = Record<string, any>;

export interface Section {
  /** The small label above the heading: "STEP 2", "ANOTHER WAY", "YOUR QUESTION". */
  chip: string;
  heading: string;
  /** Drawn large above the first step. */
  lessonTitle?: string;
  draw: DrawItem[];
}

export interface BoardFile {
  id: string;
  dataURL: string;
  mimeType: "image/svg+xml";
}

export interface Laid {
  elements: Skeleton[];
  files: BoardFile[];
  /** How many batches there are: elements appear from batch 0 up. */
  batches: number;
  bounds: { x: number; y: number; width: number; height: number };
}

/** Excalidraw's font numbers: 5 is its handwriting (Excalifont), 6 is Nunito. */
export const FONT = { hand: 5, sans: 6 } as const;
type Font = (typeof FONT)[keyof typeof FONT];

/** The width of one line of text. The whiteboard measures with the real fonts; tests estimate. */
export type Measure = (text: string, fontSize: number, font: number) => number;
export const estimate: Measure = (text, fontSize, font) => text.length * fontSize * (font === FONT.hand ? 0.56 : 0.54);

const LINE = 1.25; // Excalidraw's line height for both fonts
const INK = "#1e1e1e";
const SOFT = "#495057";
const ACCENT = "#6741d9";

export const SIZES = {
  textWidth: 460,
  gutter: 64,
  /** Space left between two sections. */
  sectionGap: 120,
  node: { width: 150, gapX: 104, gapY: 30 },
};

/** Break text into lines no wider than `max`. A word longer than a whole line (a web address) is cut to fit. */
export function wrap(text: string, max: number, fontSize: number, font: number, measure: Measure): string[] {
  const fits = (t: string) => measure(t, fontSize, font) <= max;
  const words: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let rest = word;
    while (rest.length > 1 && !fits(rest)) {
      let cut = rest.length - 1;
      while (cut > 1 && !fits(rest.slice(0, cut))) cut--;
      words.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    words.push(rest);
  }
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && !fits(next)) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

const textHeight = (lines: number, fontSize: number) => Math.ceil(lines * fontSize * LINE);
const widest = (lines: string[], fontSize: number, font: Font, measure: Measure) => Math.ceil(Math.max(0, ...lines.map((l) => measure(l, fontSize, font))));

interface Ctx {
  measure: Measure;
  uid: () => string;
  /** Kept on every shape, so the board knows which lesson drew it. */
  tag: Record<string, unknown>;
  out: Skeleton[];
  files: Map<string, BoardFile>;
  batch: number;
}

const base = { roughness: 0, strokeWidth: 1, fillStyle: "solid", opacity: 100 };

function push(c: Ctx, el: Skeleton, batch = c.batch): Skeleton {
  const made = { ...base, id: c.uid(), ...el, customData: { ...c.tag, batch, ...(el.customData ?? {}) } };
  c.out.push(made);
  return made;
}

/** Free text, already broken into lines. Returns its size. */
function text(c: Ctx, x: number, y: number, lines: string[], fontSize: number, font: Font, color: string, extra: Skeleton = {}) {
  const width = widest(lines, fontSize, font, c.measure);
  const height = textHeight(lines.length, fontSize);
  // Nothing to write (a blank table cell): the board would throw an empty text away anyway.
  if (!lines.some((l) => l.trim())) return { width: 0, height };
  push(c, { type: "text", x, y, text: lines.join("\n"), fontSize, fontFamily: font, strokeColor: color, textAlign: "left", verticalAlign: "top", lineHeight: LINE, ...extra });
  return { width, height };
}

/* ---------------------------------------------------------------- the pieces of a step */

function note(c: Ctx, x: number, y: number, body: string, width: number) {
  return text(c, x, y, wrap(body, width, 20, FONT.hand, c.measure), 20, FONT.hand, INK);
}

function bullets(c: Ctx, x: number, y: number, items: string[], width: number) {
  const group = c.uid();
  let cy = y;
  let w = 0;
  for (const item of items) {
    const lines = wrap(item, width - 26, 20, FONT.hand, c.measure);
    push(c, { type: "ellipse", x: x + 4, y: cy + 9, width: 8, height: 8, backgroundColor: ACCENT, strokeColor: ACCENT, groupIds: [group] });
    const size = text(c, x + 26, cy, lines, 20, FONT.hand, INK, { groupIds: [group] });
    w = Math.max(w, size.width + 26);
    cy += size.height + 10;
  }
  return { width: w, height: cy - 10 - y };
}

function callout(c: Ctx, x: number, y: number, body: string, width: number) {
  const pad = 16;
  const lines = wrap(body, width - pad * 2 - 6, 19, FONT.hand, c.measure);
  const height = textHeight(lines.length, 19) + pad * 2;
  const group = c.uid();
  push(c, { type: "rectangle", x, y, width, height, backgroundColor: "#fff9db", strokeColor: "#ffe066", roundness: { type: 3 }, groupIds: [group] });
  // A thicker stroke down the left edge marks it as the thing to remember.
  push(c, { type: "line", x: x + 1, y: y + 10, points: [[0, 0], [0, height - 20]], strokeColor: "#f59f00", strokeWidth: 4, groupIds: [group] });
  text(c, x + pad + 6, y + pad, lines, 19, FONT.hand, "#5c3d00", { groupIds: [group] });
  return { width, height };
}

function table(c: Ctx, x: number, y: number, columns: string[], rows: string[][]) {
  const size = 16;
  const padX = 14;
  const padY = 11;
  const group = c.uid();
  // Each column is as wide as its longest cell, within limits; longer cells wrap.
  const all = [columns, ...rows];
  const widths = columns.map((_, i) => {
    const natural = Math.max(...all.map((r) => c.measure(r[i] ?? "", size, FONT.sans)));
    return Math.ceil(Math.min(250, Math.max(96, natural + padX * 2 + 4)));
  });
  const cells = all.map((r) => columns.map((_, i) => wrap(r[i] ?? "", widths[i] - padX * 2 - 2, size, FONT.sans, c.measure)));
  const heights = cells.map((r) => textHeight(Math.max(...r.map((l) => l.length)), size) + padY * 2);
  const width = widths.reduce((a, b) => a + b, 0);
  const height = heights.reduce((a, b) => a + b, 0);

  push(c, { type: "rectangle", x, y, width, height, backgroundColor: "#ffffff", strokeColor: "#ced4da", roundness: { type: 3 }, groupIds: [group] });
  let cy = y;
  cells.forEach((row, r) => {
    let cx = x;
    row.forEach((lines, i) => {
      text(c, cx + padX, cy + padY, lines, size, FONT.sans, r === 0 ? ACCENT : INK, { groupIds: [group] });
      cx += widths[i];
    });
    cy += heights[r];
    if (r < cells.length - 1) {
      const header = r === 0;
      push(c, { type: "line", x: x + (header ? 0 : 1), y: cy, points: [[0, 0], [width - (header ? 0 : 2), 0]], strokeColor: header ? "#b197fc" : "#e9ecef", strokeWidth: header ? 2 : 1, groupIds: [group] });
    }
  });
  let cx = x;
  widths.slice(0, -1).forEach((w) => {
    cx += w;
    push(c, { type: "line", x: cx, y: y + 1, points: [[0, 0], [0, height - 2]], strokeColor: "#e9ecef", groupIds: [group] });
  });
  return { width, height };
}

/** Which column each box sits in: a box comes after every box that points to it. Loops are cut. */
export function layers(nodes: DiagramNode[], links: DiagramLink[]): Map<string, number> {
  const order = new Map(nodes.map((n, i) => [n.id, i] as const));
  const out = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  // A link that would close a loop is drawn, but doesn't push its target further along.
  const state = new Map<string, 0 | 1 | 2>();
  const forward: DiagramLink[] = [];
  for (const l of links) if (order.has(l.from) && order.has(l.to)) out.get(l.from)!.push(l.to);
  const visit = (id: string) => {
    state.set(id, 1);
    for (const to of out.get(id) ?? []) {
      if (state.get(to) === 1) continue; // back to a box we're still inside: a loop
      forward.push({ from: id, to });
      if (!state.get(to)) visit(to);
    }
    state.set(id, 2);
  };
  for (const n of nodes) if (!state.get(n.id)) visit(n.id);

  const layer = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < nodes.length; pass++) {
    let moved = false;
    for (const l of forward) {
      const want = layer.get(l.from)! + 1;
      if (layer.get(l.to)! < want) {
        layer.set(l.to, want);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return layer;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Where an arrow touches two facing sides (a0..a1 and b0..b1): the same spot on both if they overlap. */
function meet(a0: number, a1: number, b0: number, b1: number, pad: number): [number, number] {
  const lo = Math.max(a0, b0) + pad;
  const hi = Math.min(a1, b1) - pad;
  if (lo <= hi) {
    const m = clamp((a0 + a1 + b0 + b1) / 4, lo, hi);
    return [m, m];
  }
  return [clamp((b0 + b1) / 2, a0 + pad, a1 - pad), clamp((a0 + a1) / 2, b0 + pad, b1 - pad)];
}

function diagram(c: Ctx, x: number, y: number, nodes: DiagramNode[], links: DiagramLink[]) {
  const { width: W, gapX, gapY } = SIZES.node;
  const labelSize = 15;
  const labels = new Map(nodes.map((n) => [n.id, wrap(n.label, W - 18, labelSize, FONT.sans, c.measure).slice(0, 2)] as const));
  const twoLines = [...labels.values()].some((l) => l.length > 1);
  const H = twoLines ? 118 : 100;

  const layer = layers(nodes, links);
  const columns: DiagramNode[][] = [];
  for (const n of nodes) (columns[layer.get(n.id)!] ??= []).push(n);
  const cols = columns.filter(Boolean);
  // Up to four columns sit in one row. A longer chain turns back on itself in a second row, like
  // lines of text read there and back, so it never runs off the side or far down the board.
  const perRow = 4;
  const across = gapY; // the gap between boxes that share a column
  // The gap an arrow crosses: wide enough for the longest words written on an arrow.
  const wordy = Math.max(0, ...links.map((l) => (l.label ? c.measure(l.label, 13, FONT.sans) : 0)));
  const along = Math.round(Math.min(210, Math.max(gapX, wordy + 76)));
  const rowGap = wordy ? 84 : 64;
  const size = H; // how much room a box takes down its column

  // Each box lines up with the boxes that point to it, so most arrows run straight.
  const place = new Map<string, number>();
  cols.forEach((col, i) => {
    const wants = col.map((n, j) => {
      const from = links.filter((l) => l.to === n.id && place.has(l.from) && layer.get(l.from)! < i).map((l) => place.get(l.from)!);
      return { n, j, want: from.length ? from.reduce((a, b) => a + b, 0) / from.length : null };
    });
    wants.sort((a, b) => (a.want ?? a.j * 1e6) - (b.want ?? b.j * 1e6) || a.j - b.j);
    let prev = -Infinity;
    const put = wants.map((w) => (prev = Math.max(w.want ?? (prev === -Infinity ? 0 : prev + size + across), prev === -Infinity ? -Infinity : prev + size + across)));
    // Boxes that had to make room for each other share the difference, so the group stays centred.
    const led = wants.map((w, k) => (w.want === null ? null : w.want - put[k])).filter((d): d is number => d !== null);
    const shift = led.length ? led.reduce((a, b) => a + b, 0) / led.length : -(put[put.length - 1] ?? 0) / 2;
    wants.forEach((w, k) => place.set(w.n.id, put[k] + shift));
  });
  // Each row is as tall as its tallest column.
  const rowOf = (i: number) => Math.floor(i / perRow);
  const rows: { least: number; height: number; top: number }[] = [];
  cols.forEach((col, i) => {
    const at = col.map((n) => place.get(n.id)!);
    const row = (rows[rowOf(i)] ??= { least: at[0], height: size, top: 0 });
    const least = Math.min(row.least, ...at);
    const far = Math.max(row.least + row.height, ...at.map((v) => v + size));
    row.least = least;
    row.height = far - least;
  });
  rows.forEach((row, r) => (row.top = r ? rows[r - 1].top + rows[r - 1].height + rowGap : 0));

  const box = new Map<string, { x: number; y: number; id: string; group: string }>();
  let batch = c.batch;
  const batchOf = new Map<string, number>();
  cols.forEach((col, i) => {
    const row = rows[rowOf(i)];
    // Odd rows run right to left, so the chain's turn is one short arrow straight down.
    const k = rowOf(i) % 2 ? perRow - 1 - (i % perRow) : i % perRow;
    col.forEach((n) => {
      const bx = x + k * (W + along);
      const by = y + Math.round(row.top + place.get(n.id)! - row.least);
      const tone = TONES[iconTone(n.icon)];
      const group = c.uid();
      const rect = push(
        c,
        {
          type: "rectangle",
          x: bx,
          y: by,
          width: W,
          height: H,
          backgroundColor: tone.tint,
          strokeColor: tone.edge,
          roundness: { type: 3 },
          groupIds: [group],
          label: { text: labels.get(n.id)!.join("\n"), fontSize: labelSize, fontFamily: FONT.sans, strokeColor: INK, textAlign: "center", verticalAlign: "bottom", groupIds: [group] },
        },
        batch,
      );
      const fileId = iconFileId(n.icon);
      if (!c.files.has(fileId)) c.files.set(fileId, { id: fileId, dataURL: iconDataUrl(n.icon), mimeType: "image/svg+xml" });
      push(c, { type: "image", x: bx + W / 2 - 21, y: by + 14, width: 42, height: 42, fileId, status: "saved", scale: [1, 1], strokeColor: "transparent", backgroundColor: "transparent", groupIds: [group] }, batch);
      box.set(n.id, { x: bx, y: by, id: rect.id, group });
      batchOf.set(n.id, batch);
    });
    batch++;
  });

  const pairs = new Set(links.map((l) => `${l.from}>${l.to}`));
  for (const l of links) {
    const a = box.get(l.from);
    const b = box.get(l.to);
    if (!a || !b) continue;
    const ac = { x: a.x + W / 2, y: a.y + H / 2 };
    const bc = { x: b.x + W / 2, y: b.y + H / 2 };
    const dx = bc.x - ac.x;
    const dy = bc.y - ac.y;
    // Leave by the side that faces the other box, with a little air at each end. Along that side,
    // the two ends meet at the same height when the boxes overlap enough (a level arrow), and
    // otherwise each end sits as near the other box as its side allows (the gentlest slope).
    const sideways = Math.abs(dx) / (W + along) >= Math.abs(dy) / (H + rowGap);
    const air = 7;
    const [p, q] = sideways ? meet(a.y, a.y + H, b.y, b.y + H, 16) : meet(a.x, a.x + W, b.x, b.x + W, 24);
    let sx = sideways ? ac.x + Math.sign(dx) * (W / 2 + air) : p;
    let sy = sideways ? p : ac.y + Math.sign(dy) * (H / 2 + air);
    let ex = sideways ? bc.x - Math.sign(dx) * (W / 2 + air) : q;
    let ey = sideways ? q : bc.y - Math.sign(dy) * (H / 2 + air);
    // Two boxes that point at each other: slide each arrow to its own side so both show.
    if (pairs.has(`${l.to}>${l.from}`)) {
      const shift = l.from < l.to ? -11 : 11;
      const keep = (v: number, lo: number, hi: number) => Math.min(hi - 8, Math.max(lo + 8, v + shift));
      if (sideways) {
        sy = keep(sy, a.y, a.y + H);
        ey = keep(ey, b.y, b.y + H);
      } else {
        sx = keep(sx, a.x, a.x + W);
        ex = keep(ex, b.x, b.x + W);
      }
    }
    push(
      c,
      {
        type: "arrow",
        x: sx,
        y: sy,
        width: Math.abs(ex - sx),
        height: Math.abs(ey - sy),
        points: [[0, 0], [ex - sx, ey - sy]],
        strokeColor: "#868e96",
        strokeWidth: 1.5,
        endArrowhead: "triangle",
        startArrowhead: null,
        // Which boxes it joins: the board ties the arrow to them, so it follows when one is moved.
        customData: { link: { from: a.id, to: b.id } },
        ...(l.label ? { label: { text: l.label, fontSize: 13, fontFamily: FONT.sans, strokeColor: SOFT } } : {}),
      },
      Math.max(batchOf.get(l.from) ?? c.batch, batchOf.get(l.to) ?? c.batch),
    );
  }
  c.batch = batch - 1;
  const wide = Math.min(cols.length, perRow);
  const last = rows[rows.length - 1];
  return { width: wide * W + (wide - 1) * along, height: Math.ceil(last.top + last.height) };
}

/* ---------------------------------------------------------------- a whole step */

/** Wider than this, a step's picture goes under its words instead of beside them. */
export const MAX_WIDTH = 1320;

export function layoutSection(
  section: Section,
  origin: { x: number; y: number },
  opts: { uid: () => string; measure?: Measure; tag?: Record<string, unknown>; /** A narrower limit, for a small screen. */ maxWidth?: number },
): Laid {
  const beside = build(section, origin, opts, false);
  const limit = Math.min(MAX_WIDTH, opts.maxWidth ?? MAX_WIDTH);
  return beside.bounds.width > limit && section.draw.some(isText) && section.draw.some((d) => !isText(d)) ? build(section, origin, opts, true) : beside;
}

const isText = (d: DrawItem) => d.type === "note" || d.type === "bullets" || d.type === "callout";

function build(section: Section, origin: { x: number; y: number }, opts: { uid: () => string; measure?: Measure; tag?: Record<string, unknown>; maxWidth?: number }, stacked: boolean): Laid {
  const c: Ctx = { measure: opts.measure ?? estimate, uid: opts.uid, tag: opts.tag ?? {}, out: [], files: new Map(), batch: 0 };
  const { x } = origin;
  let y = origin.y;
  let right = x;

  if (section.lessonTitle) {
    const big = (opts.maxWidth ?? 900) < 700 ? 32 : 40; // a little smaller on a narrow board
    const lines = wrap(section.lessonTitle, Math.min(900, opts.maxWidth ?? 900), big, FONT.hand, c.measure);
    const size = text(c, x, y, lines, big, FONT.hand, INK);
    y += size.height + 10;
    push(c, { type: "line", x, y, points: [[0, 0], [Math.min(Math.max(size.width, 120), 900), 0]], strokeColor: "#b197fc", strokeWidth: 4 });
    y += 44;
    right = Math.max(right, x + size.width);
  }

  // The label ("STEP 2") in its pill, then the heading.
  const chipWidth = Math.ceil(c.measure(section.chip, 12, FONT.sans)) + 24;
  const chipGroup = c.uid();
  push(c, { type: "rectangle", x, y, width: chipWidth, height: 26, backgroundColor: "#f3f0ff", strokeColor: "transparent", roundness: { type: 3 }, groupIds: [chipGroup] });
  text(c, x + 12, y + 5, [section.chip], 12, FONT.sans, ACCENT, { groupIds: [chipGroup] });
  y += 26 + 12;
  const headLines = wrap(section.heading, Math.min(820, opts.maxWidth ?? 820), 28, FONT.hand, c.measure);
  const head = text(c, x, y, headLines, 28, FONT.hand, INK);
  right = Math.max(right, x + head.width, x + chipWidth);
  y += head.height + 22;

  // Words go down the left. Pictures and tables go on the right; or under the words when there
  // are no words, or when side by side would be too wide to read comfortably.
  const hasText = section.draw.some(isText);
  const leftWidth = stacked ? Math.max(SIZES.textWidth, Math.min(640, opts.maxWidth ?? 640)) : SIZES.textWidth;
  const rightX = hasText && !stacked ? x + leftWidth + SIZES.gutter : x;
  let leftY = y;
  let rightY = y;
  // Under the words, the words are drawn first so the picture knows where they end.
  const order = stacked ? [...section.draw.filter(isText), ...section.draw.filter((d) => !isText(d))] : section.draw;

  for (const item of order) {
    c.batch++;
    if (stacked && !isText(item)) rightY = Math.max(rightY, leftY + 10);
    if (item.type === "note") {
      const s = note(c, x, leftY, item.text, leftWidth);
      leftY += s.height + 18;
      right = Math.max(right, x + s.width);
    } else if (item.type === "bullets") {
      const s = bullets(c, x, leftY, item.items, leftWidth);
      leftY += s.height + 20;
      right = Math.max(right, x + s.width);
    } else if (item.type === "callout") {
      const s = callout(c, x, leftY + 2, item.text, leftWidth);
      leftY += s.height + 22;
      right = Math.max(right, x + s.width);
    } else if (item.type === "table") {
      const s = table(c, rightX, rightY, item.columns, item.rows);
      rightY += s.height + 32;
      right = Math.max(right, rightX + s.width);
    } else {
      const s = diagram(c, rightX, rightY + 4, item.nodes, item.links);
      rightY += s.height + 36;
      right = Math.max(right, rightX + s.width);
    }
  }

  const bottom = Math.max(leftY, rightY, y) - 18;
  return {
    elements: c.out,
    files: [...c.files.values()],
    batches: c.batch + 1,
    bounds: { x, y: origin.y, width: Math.ceil(right - x), height: Math.ceil(bottom - origin.y) },
  };
}

/** Where the next section starts: under everything already on the board. */
export function nextOrigin(elements: readonly any[] | undefined, lessonX: number | null): { x: number; y: number } {
  const live = (elements ?? []).filter((e) => e && !e.isDeleted && Number.isFinite(e.x) && Number.isFinite(e.y));
  if (!live.length) return { x: lessonX ?? 0, y: 0 };
  let minX = Infinity;
  let maxY = -Infinity;
  for (const e of live) {
    // Lines and arrows can run up or left of where they start.
    const xs = Array.isArray(e.points) && e.points.length ? e.points.map((p: number[]) => e.x + p[0]) : [e.x, e.x + (e.width ?? 0)];
    const ys = Array.isArray(e.points) && e.points.length ? e.points.map((p: number[]) => e.y + p[1]) : [e.y, e.y + (e.height ?? 0)];
    minX = Math.min(minX, ...xs);
    maxY = Math.max(maxY, ...ys);
  }
  return { x: lessonX ?? Math.round(minX), y: Math.round(maxY + SIZES.sectionGap) };
}
