import { describe, expect, it } from "vitest";
import { parseStep } from "./tutorCore";
import { MAX_WIDTH, SIZES, layers, layoutSection, nextOrigin, wrap, estimate, FONT, type Skeleton } from "./tutorLayout";
import { SAMPLE_STEPS } from "./tutorSample";
import { iconDataUrl, iconSvg } from "./tutorIcons";
import { ICONS } from "./tutorCore";

let n = 0;
const uid = () => `e${++n}`;

/** The space a shape takes (lines and arrows run along their points). */
function boxOf(e: Skeleton) {
  if (Array.isArray(e.points)) {
    const xs = e.points.map((p: number[]) => e.x + p[0]);
    const ys = e.points.map((p: number[]) => e.y + p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
  }
  if (e.type === "text") {
    const lines = String(e.text).split("\n");
    const w = Math.max(...lines.map((l) => estimate(l, e.fontSize, e.fontFamily)));
    return { x: e.x, y: e.y, r: e.x + w, b: e.y + lines.length * e.fontSize * 1.25 };
  }
  return { x: e.x, y: e.y, r: e.x + e.width, b: e.y + e.height };
}
const overlap = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;

describe("breaking text into lines", () => {
  it("keeps each line inside the width, and never loses a word", () => {
    const text = "The service saves the long address under a brand new code";
    const lines = wrap(text, 200, 20, FONT.hand, estimate);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(estimate(l, 20, FONT.hand)).toBeLessThanOrEqual(200);
    expect(lines.join(" ")).toBe(text);
  });
  it("cuts a word that is longer than a whole line, like a web address", () => {
    const lines = wrap("see shop.com/shoes/running?colour=blue&size=9 now", 120, 16, FONT.sans, estimate);
    for (const l of lines) expect(estimate(l, 16, FONT.sans)).toBeLessThanOrEqual(120);
    expect(lines.join("").replace(/ /g, "")).toBe("seeshop.com/shoes/running?colour=blue&size=9now");
  });
});

describe("placing a diagram's boxes", () => {
  const nodes = ["a", "b", "c", "d"].map((id) => ({ id, label: id, icon: "box" as const }));
  it("puts each box after the boxes that point to it", () => {
    const l = layers(nodes, [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "c" }, { from: "a", to: "d" }]);
    expect([...l.values()]).toEqual([0, 1, 2, 1]);
  });
  it("survives a loop", () => {
    const l = layers(nodes, [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "b", to: "c" }, { from: "c", to: "a" }]);
    expect([l.get("a"), l.get("b"), l.get("c")]).toEqual([0, 1, 2]);
  });
});

describe("laying out a step", () => {
  it("draws the ready-made lesson with nothing on top of anything else", () => {
    for (const [i, step] of SAMPLE_STEPS.entries()) {
      n = 0;
      const laid = layoutSection({ chip: `STEP ${i + 1}`, heading: "A heading", lessonTitle: i === 0 ? "How a URL shortener works" : undefined, draw: parseStep(JSON.stringify(step)).draw }, { x: 100, y: 200 }, { uid });
      // Things that stand alone: text outside a group, and each group as a whole.
      const blocks = new Map<string, ReturnType<typeof boxOf>>();
      for (const e of laid.elements) {
        if (e.type === "arrow") continue;
        const key = e.groupIds?.[0] ?? e.id;
        const b = boxOf(e);
        const have = blocks.get(key);
        blocks.set(key, have ? { x: Math.min(have.x, b.x), y: Math.min(have.y, b.y), r: Math.max(have.r, b.r), b: Math.max(have.b, b.b) } : b);
      }
      const list = [...blocks.values()];
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) expect(overlap(list[a], list[b]), `step ${i + 1}: ${a} and ${b}`).toBe(false);
      // Everything sits inside the space the step says it takes, at or after where it was asked to start.
      for (const b of list) {
        expect(b.x).toBeGreaterThanOrEqual(100);
        expect(b.y).toBeGreaterThanOrEqual(200);
        expect(b.r).toBeLessThanOrEqual(100 + laid.bounds.width + 1);
        expect(b.b).toBeLessThanOrEqual(200 + laid.bounds.height + 1);
      }
    }
  });

  it("puts words on the left and the picture on the right; a picture alone starts at the left", () => {
    n = 0;
    const both = layoutSection({ chip: "STEP 1", heading: "H", draw: SAMPLE_STEPS[1].draw }, { x: 0, y: 0 }, { uid });
    const boxes = both.elements.filter((e) => e.type === "rectangle" && e.label);
    expect(Math.min(...boxes.map((e) => e.x))).toBe(SIZES.textWidth + SIZES.gutter);
    const alone = layoutSection({ chip: "STEP 1", heading: "H", draw: [SAMPLE_STEPS[1].draw[0]] }, { x: 0, y: 0 }, { uid });
    expect(Math.min(...alone.elements.filter((e) => e.type === "rectangle" && e.label).map((e) => e.x))).toBe(0);
  });

  it("ties each arrow to its two boxes, stops short of both, and keeps one picture per icon", () => {
    n = 0;
    const laid = layoutSection({ chip: "STEP 3", heading: "H", draw: [SAMPLE_STEPS[2].draw[0]] }, { x: 0, y: 0 }, { uid });
    const boxes = new Map(laid.elements.filter((e) => e.type === "rectangle" && e.label).map((e) => [e.id, boxOf(e)] as const));
    const arrows = laid.elements.filter((e) => e.type === "arrow");
    expect(arrows).toHaveLength(4);
    for (const a of arrows) {
      expect(boxes.has(a.customData.link.from) && boxes.has(a.customData.link.to)).toBe(true);
      const end = { x: a.x + a.points[1][0], y: a.y + a.points[1][1] };
      for (const b of boxes.values()) {
        expect(a.x > b.x && a.x < b.r && a.y > b.y && a.y < b.b).toBe(false);
        expect(end.x > b.x && end.x < b.r && end.y > b.y && end.y < b.b).toBe(false);
      }
    }
    // Browser ⇄ Link service: the two arrows run side by side, not on top of each other.
    const pair = arrows.filter((a) => arrows.some((o) => o !== a && o.customData.link.from === a.customData.link.to && o.customData.link.to === a.customData.link.from));
    expect(pair).toHaveLength(2);
    expect(pair[0].y).not.toBe(pair[1].y);
    expect(laid.files.map((f) => f.id).sort()).toEqual(["dovli-tutor-icon-browser", "dovli-tutor-icon-database", "dovli-tutor-icon-globe", "dovli-tutor-icon-server"]);
  });

  it("puts the picture under the words when side by side would be too wide", () => {
    n = 0;
    const laid = layoutSection({ chip: "STEP 5", heading: "H", draw: SAMPLE_STEPS[4].draw }, { x: 0, y: 0 }, { uid });
    expect(laid.bounds.width).toBeLessThanOrEqual(MAX_WIDTH);
    const boxes = laid.elements.filter((e) => e.type === "rectangle" && e.label);
    const words = laid.elements.filter((e) => e.type === "text" && e.fontFamily === FONT.hand);
    expect(Math.min(...boxes.map((e) => e.x))).toBe(0);
    expect(Math.min(...boxes.map((e) => e.y))).toBeGreaterThan(Math.max(...words.map((e) => e.y)));
  });

  it("turns a long chain back on itself in a second row, instead of running off the side", () => {
    n = 0;
    const nodes = Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, label: `Stage ${i}`, icon: "gear" as const }));
    const links = nodes.slice(1).map((x, i) => ({ from: nodes[i].id, to: x.id }));
    const laid = layoutSection({ chip: "STEP 1", heading: "H", draw: [{ type: "diagram", nodes, links }] }, { x: 0, y: 0 }, { uid });
    const boxes = laid.elements.filter((e) => e.type === "rectangle" && e.label);
    const xs = [...new Set(boxes.map((e) => e.x))].sort((a, b) => a - b);
    const ys = [...new Set(boxes.map((e) => e.y))].sort((a, b) => a - b);
    expect(xs).toHaveLength(4);
    expect(ys).toHaveLength(2);
    // The fifth box sits right under the fourth, and the sixth to its left.
    expect([boxes[4].x, boxes[4].y]).toEqual([boxes[3].x, ys[1]]);
    expect(boxes[5].x).toBe(xs[2]);
    // Every arrow runs straight: level along a row, or straight down at the turn.
    for (const a of laid.elements.filter((e) => e.type === "arrow")) expect(a.points[1][0] === 0 || a.points[1][1] === 0).toBe(true);
    expect(laid.bounds.width).toBeLessThan(1000);
  });

  it("numbers what appears when, in order, with a diagram's arrows after their boxes", () => {
    n = 0;
    const laid = layoutSection({ chip: "STEP 2", heading: "H", draw: SAMPLE_STEPS[1].draw }, { x: 0, y: 0 }, { uid, tag: { tutor: "L1" } });
    const batches = laid.elements.map((e) => e.customData.batch);
    expect(Math.max(...batches)).toBe(laid.batches - 1);
    expect(laid.elements.every((e) => e.customData.tutor === "L1")).toBe(true);
    const byId = new Map(laid.elements.map((e) => [e.id, e] as const));
    for (const a of laid.elements.filter((e) => e.type === "arrow")) {
      expect(a.customData.batch).toBeGreaterThanOrEqual(byId.get(a.customData.link.from)!.customData.batch);
      expect(a.customData.batch).toBeGreaterThanOrEqual(byId.get(a.customData.link.to)!.customData.batch);
    }
  });
});

describe("where the next step goes", () => {
  it("starts an empty board at its corner", () => {
    expect(nextOrigin([], null)).toEqual({ x: 0, y: 0 });
    expect(nextOrigin([{ x: 5, y: 5, width: 10, height: 10, isDeleted: true }], null)).toEqual({ x: 0, y: 0 });
  });
  it("goes under everything already there, lined up with the lesson", () => {
    const els = [
      { x: 40, y: 10, width: 100, height: 50 },
      { type: "arrow", x: 300, y: 400, points: [[0, 0], [-280, 90]] },
    ];
    expect(nextOrigin(els, null)).toEqual({ x: 20, y: 490 + SIZES.sectionGap });
    expect(nextOrigin(els, 700)).toEqual({ x: 700, y: 490 + SIZES.sectionGap });
  });
});

describe("icons", () => {
  it("has a small, well-formed drawing for every name", () => {
    for (const name of ICONS) {
      const svg = iconSvg(name);
      expect(svg.startsWith("<svg ") && svg.endsWith("</svg>")).toBe(true);
      expect(svg.length).toBeLessThan(900);
      expect((svg.match(/</g) ?? []).length).toBe((svg.match(/>/g) ?? []).length);
      expect(atob(iconDataUrl(name).split(",")[1])).toBe(svg);
    }
  });
});
