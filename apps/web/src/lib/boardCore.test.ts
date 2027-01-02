import { describe, expect, it } from "vitest";
import type { Change } from "./assistantCore";
import { boardListing, editBoard, touchedShapes, untouchBoard, type BoardChange } from "./boardCore";

// A small board: Server (a picture and its card, as the guide draws them) → Database, a free note, a hand-drawn line.
const base = { angle: 0, version: 3, isDeleted: false, groupIds: [], boundElements: null, strokeColor: "#1e1e1e", backgroundColor: "transparent" };
const text = (id: string, containerId: string | null, words: string, x: number, y: number) => ({ ...base, id, type: "text", x, y, width: words.length * 8, height: 20, text: words, originalText: words, fontSize: 16, fontFamily: 6, lineHeight: 1.25, textAlign: "center", verticalAlign: "middle", containerId });
const board = () => [
  { ...base, id: "server", type: "rectangle", x: 0, y: 0, width: 150, height: 100, groupIds: ["g1"], backgroundColor: "#e7f5ff", strokeColor: "#a5d8ff", customData: { tutor: "l1", part: 0 } },
  { ...text("server-t", "server", "Server", 50, 40), groupIds: ["g1"] },
  { ...base, id: "server-icon", type: "image", x: 54, y: 14, width: 42, height: 42, groupIds: ["g1"], customData: { tutor: "l1" } },
  { ...base, id: "db", type: "rectangle", x: 254, y: 0, width: 150, height: 100 },
  text("db-t", "db", "Database", 297, 40),
  { ...base, id: "asks", type: "arrow", x: 158, y: 50, width: 88, height: 0, points: [[0, 0], [88, 0]], startBinding: { elementId: "server" }, endBinding: { elementId: "db" }, strokeColor: "#868e96" },
  text("asks-t", "asks", "asks", 186, 40),
  { ...text("note", null, "Draft, not final", 0, 200), strokeColor: "#e03131" },
  { ...base, id: "scribble", type: "freedraw", x: 0, y: 300, width: 40, height: 40, points: [[0, 0]] },
];

let n = 0;
const edit = (changes: BoardChange[], els: any[] = board(), diagram?: any) => {
  const ids = boardListing(els).ids;
  return editBoard(els, changes, { shape: (ref) => ids[Number(/^s(\d+)$/.exec(ref)?.[1]) - 1], uid: () => `new${++n}`, diagram });
};
const live = (els: any[]) => els.filter((e) => !e.isDeleted);
const says = (els: any[]) => boardListing(els).text;
/** What a person sees of a shape. */
const seen = (e: any) => [e.id, e.x, e.y, e.width, e.height, e.text, e.strokeColor, e.backgroundColor];
const overlap = (a: any, b: any) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("reading a whiteboard", () => {
  it("numbers the shapes with their words and colours, and the arrows with what they join", () => {
    expect(says(board())).toBe(
      ['[s1] box "Server" (blue)', '[s2] box "Database"', '[s3] text "Draft, not final" (red)', '[s4] arrow s1 -> s2 "asks"', "(Also 1 hand-drawn line, which you can't read.)"].join("\n"),
    );
  });
  it("leaves out what was removed, carries on numbering, and says when it stops early", () => {
    const els = board().map((e) => (e.id === "note" ? { ...e, isDeleted: true } : e));
    expect(boardListing(els, 7).text.split("\n")[0]).toBe('[s8] box "Server" (blue)');
    expect(boardListing(els).text).not.toContain("Draft");
    const short = boardListing(board(), 0, 50);
    expect(short.truncated).toBe(true);
    expect(short.ids).toEqual(["server", "db"]);
  });
});

describe("changing a whiteboard", () => {
  it("renames a box and nothing else moves, resizes or changes colour", () => {
    const before = board();
    const out = edit([{ op: "update_shape", shape: "s1", label: "API gateway" }], before);
    expect(says(out.elements)).toContain('[s1] box "API gateway" (blue)');
    expect(out.elements.filter((e) => e.id !== "server-t").map(seen)).toEqual(before.filter((e) => e.id !== "server-t").map(seen));
    // Still centred in its box.
    const label = out.elements.find((e) => e.id === "server-t");
    expect(label.x + label.width / 2).toBeCloseTo(75, 0);
    expect(label.y + label.height / 2).toBeCloseTo(50, 0);
    expect(out.done).toEqual(["Renamed “Server” to “API gateway”"]);
  });
  it("breaks a long name into lines that stay inside the box", () => {
    const out = edit([{ op: "update_shape", shape: "s1", label: "The API gateway that checks every request and hands it to the right service behind it" }]);
    const [box, label] = [out.elements.find((e) => e.id === "server"), out.elements.find((e) => e.id === "server-t")];
    expect(label.text.split("\n").length).toBeGreaterThan(1);
    expect(label.y).toBeGreaterThanOrEqual(box.y);
    expect(label.y + label.height).toBeLessThanOrEqual(box.y + box.height);
    expect(label.width).toBeLessThanOrEqual(box.width);
  });
  it("recolours a box, an arrow's words stay", () => {
    const out = edit([{ op: "update_shape", shape: "s2", color: "green" }]);
    expect(says(out.elements)).toContain('[s2] box "Database" (green)');
    expect(says(out.elements)).toContain('arrow s1 -> s2 "asks"');
  });
  it("adds a box after another: joined by an arrow, near it, over nothing, in the same look", () => {
    const before = board();
    const out = edit([{ op: "add_shape", label: "Cache", kind: "box", from: "s2" }], before);
    const cache = live(out.elements).find((e) => e.type === "rectangle" && !before.some((b) => b.id === e.id));
    expect(boardListing(out.elements).text).toMatch(/box "Cache"/);
    expect(before.filter((e) => e.type !== "arrow").some((e) => overlap(e, cache))).toBe(false);
    expect(cache.x).toBeGreaterThan(404);
    expect(cache.x - 404).toBeLessThan(200);
    const arrow = live(out.elements).find((e) => e.type === "arrow" && e.endBinding?.elementId === cache.id);
    expect(arrow.startBinding.elementId).toBe("db");
    // Both boxes know about the arrow, so it follows when one is moved.
    for (const id of ["db", cache.id]) expect(out.elements.find((e) => e.id === id).boundElements).toContainEqual({ type: "arrow", id: arrow.id });
    expect([cache.width, cache.strokeColor]).toEqual([150, "#1e1e1e"]);
    expect(out.done).toEqual(["Added “Cache” after “Database”"]);
  });
  it("finds room that isn't on top of an arrow or behind another box", () => {
    // Server's right side is taken by Database, and an arrow runs down from there to Archive.
    const els = [...board().filter((e) => !["note", "scribble"].includes(e.id)), { ...base, id: "archive", type: "rectangle", x: 254, y: 400, width: 150, height: 100 }, { ...base, id: "down", type: "arrow", x: 329, y: 108, width: 0, height: 284, points: [[0, 0], [0, 284]], startBinding: { elementId: "db" }, endBinding: { elementId: "archive" } }];
    const out = edit([{ op: "add_shape", label: "Cache", kind: "box", from: "s1" }], els);
    const cache = out.elements.find((e) => e.type === "rectangle" && e.id.startsWith("new"));
    expect(cache.x < 329 && cache.x + cache.width > 329 && cache.y < 392 && cache.y + cache.height > 108).toBe(false);
    expect(els.filter((e) => e.type !== "arrow").some((e) => overlap(e, cache))).toBe(false);
    expect(cache.x).toBeLessThan(404); // not on the far side of Database, with an arrow running through it
  });
  it("puts a box between two joined ones in place of their arrow, keeping its words", () => {
    const out = edit([{ op: "add_shape", label: "Cache", kind: "box", from: "s1", to: "s2" }]);
    const list = says(out.elements);
    expect(list).not.toMatch(/arrow s1 -> s2/);
    expect(list.match(/arrow/g)).toHaveLength(2);
    expect(list).toContain('"asks"');
  });
  it("lets later changes name a shape added in the same answer", () => {
    const out = edit([
      { op: "add_shape", label: "Cache", kind: "diamond" },
      { op: "connect", from: "Cache", to: "s1", label: "warms" },
    ]);
    expect(says(out.elements)).toMatch(/diamond "Cache"/);
    expect(says(out.elements)).toContain('"warms"');
    expect(out.skipped).toEqual([]);
  });
  it("labels the arrow that's there instead of drawing a second one", () => {
    const out = edit([{ op: "connect", from: "s1", to: "s2", label: "queries" }]);
    expect(says(out.elements).match(/arrow/g)).toHaveLength(1);
    expect(says(out.elements)).toContain('"queries"');
  });
  it("removes a box with its label, its picture and the arrows to it", () => {
    const out = edit([{ op: "delete_shapes", shapes: ["s1"] }]);
    expect(live(out.elements).map((e) => e.id)).toEqual(["db", "db-t", "note", "scribble"]);
    expect(out.done).toEqual(["Removed “Server” and 1 arrow"]);
  });
  it("says what it couldn't find and does the rest", () => {
    const out = edit([{ op: "update_shape", shape: "s99", label: "x" }, { op: "update_shape", shape: "s2", label: "Postgres" }]);
    expect(out.skipped).toHaveLength(1);
    expect(says(out.elements)).toContain("Postgres");
  });
  const drawn = () => ({ elements: [{ ...base, id: "d1", type: "rectangle", x: 10, y: 10, width: 80, height: 40 }, text("d1-t", "d1", "Start", 20, 20)], files: {} });
  it("adds a diagram under everything else", () => {
    const out = edit([{ op: "add_diagram", mermaid: "flowchart LR" }], board(), drawn);
    expect(out.elements.find((e) => e.id === "d1").y).toBeGreaterThan(340);
    expect(live(out.elements)).toHaveLength(board().length + 2);
  });
  it("redraws the board but keeps what was drawn by hand, and keeps everything if the drawing fails", () => {
    const out = edit([{ op: "redraw_board", mermaid: "flowchart LR" }], board(), drawn);
    expect(live(out.elements).map((e) => e.id)).toEqual(["scribble", "d1", "d1-t"]);
    const failed = edit([{ op: "redraw_board", mermaid: "nonsense" }], board(), () => null);
    expect(live(failed.elements)).toHaveLength(board().length);
    expect(failed.skipped).toHaveLength(1);
  });
});

describe("taking a whiteboard change back", () => {
  const changes: Change[] = [{ op: "update_shape", shape: "s1", label: "API" }, { op: "add_shape", label: "Cache", kind: "box", from: "s2" }, { op: "delete_shapes", shapes: ["s3"] }];
  it("puts every shape back and keeps what was drawn since", () => {
    const before = board();
    const after = edit(changes as BoardChange[], before).elements;
    const since = [...after.filter((e) => !e.isDeleted), { ...base, id: "mine", type: "ellipse", x: 900, y: 900, width: 50, height: 50 }];
    const back = untouchBoard(since, touchedShapes(before, after))!;
    expect(says(back)).toBe(says([...before, since.at(-1)!]));
  });
  it("refuses when a shape it changed has been changed again", () => {
    const before = board();
    const after = edit(changes as BoardChange[], before).elements;
    const moved = after.map((e) => (e.id === "server-t" ? { ...e, text: "My own words" } : e));
    expect(untouchBoard(moved, touchedShapes(before, after))).toBeNull();
  });
  it("refuses when a shape it changed has been restyled, rewired or written on since", () => {
    const before = board();
    const after = edit(changes as BoardChange[], before).elements;
    const touched = touchedShapes(before, after);
    const cache = after.find((e) => e.type === "rectangle" && !before.some((b) => b.id === e.id))!;
    const arrow = after.find((e) => e.type === "arrow" && e.endBinding?.elementId === cache.id)!;
    const since = (id: string, patch: object) => after.map((e) => (e.id === id ? { ...e, ...patch } : e));
    for (const els of [
      since(cache.id, { strokeStyle: "dashed" }),
      since(cache.id, { opacity: 40 }),
      since(cache.id, { angle: 1 }),
      since(cache.id, { link: "https://a.example" }),
      since(arrow.id, { endBinding: { elementId: "note" } }),
      since(arrow.id, { points: [[0, 0], [30, 60], arrow.points.at(-1)] }),
      since(cache.id, { locked: true }),
      [...since(cache.id, { boundElements: [...cache.boundElements, { type: "arrow", id: "mine" }] }), { ...arrow, id: "mine" }],
      since(cache.id, { boundElements: [] }),
      since(cache.id, { groupIds: ["g1"] }),
      [...since(cache.id, { frameId: "f" }), { ...base, id: "f", type: "frame", x: 0, y: 0, width: 999, height: 999 }],
    ]) expect(untouchBoard(els, touched)).toBeNull();
    // What a board does to its shapes when it's opened isn't an edit.
    expect(untouchBoard(after.map((e) => ({ ...e, groupIds: e.groupIds ?? [], frameId: e.frameId ?? null, link: e.link ?? undefined, locked: !!e.locked, boundElements: e.boundElements ? [...e.boundElements].reverse() : [], index: "a1", version: 9, points: e.points?.map(([x, y]: number[]) => [x + 0.01, y]) })), touched)).not.toBeNull();
  });
  it("refuses to take away a shape the person has written in", () => {
    const before = board();
    const after = edit([{ op: "add_shape", label: "Cache", kind: "box" }], before).elements;
    const box = after.find((e) => e.type === "rectangle" && !before.some((b) => b.id === e.id))!;
    expect(untouchBoard([...after, text("mine", box.id, "My note", box.x, box.y)], touchedShapes(before, after))).toBeNull();
  });
});
