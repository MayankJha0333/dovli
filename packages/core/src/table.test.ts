import { describe, expect, it } from "vitest";
import { mergeBlocks } from "./merge";
import { pageText } from "./pages";
import { addRow, addStatusColumn, boardGroups, cellText, groupColumn, readTable, removeOption, setCell, setColumnType, sortedRows, titleColumn, viewOf, type TableData } from "./table";

const old = JSON.stringify({
  columns: [
    { id: "n", name: "Name", type: "text" },
    { id: "w", name: "Stage", type: "text" },
  ],
  rows: [
    { id: "r1", cells: { n: "Plan", w: "Later" } },
    { id: "r2", cells: { n: "Build", w: "Now" } },
    { id: "r3", cells: { n: "Ship", w: "" } },
  ],
});
const table = () => readTable(old)!;
const names = (t: TableData, rows = t.rows) => rows.map((r) => r.cells.n);

describe("sortable table data", () => {
  it("reads a table saved before views as a plain table", () => {
    const t = table();
    expect(viewOf(t)).toBe("table");
    expect(t.sort).toBeNull();
    expect(groupColumn(t)).toBeUndefined();
    expect(JSON.stringify(t)).not.toMatch(/view|groupBy|options/);
    expect(readTable("not a table")).toBeNull();
  });

  it("turns text into choices and back without losing a word", () => {
    const choices = setColumnType(table(), "w", "select");
    const col = choices.columns[1];
    expect(col.options!.map((o) => o.name)).toEqual(["Later", "Now"]);
    expect(choices.rows.map((r) => cellText(col, r.cells.w))).toEqual(["Later", "Now", ""]);
    const back = setColumnType(choices, "w", "text");
    expect(back.rows.map((r) => r.cells.w)).toEqual(["Later", "Now", ""]);
    // Again: the same choices, not a second set.
    expect(setColumnType(back, "w", "select").columns[1].options).toEqual(col.options);
  });

  it("groups a board by choice, with the rows that have none first", () => {
    let t = addStatusColumn(table());
    const col = groupColumn(t)!;
    expect(col.options!.map((o) => o.name)).toEqual(["To do", "Doing", "Done"]);
    const doing = col.options![1].id;
    t = setCell(t, "r2", col.id, doing);
    t = addRow(t, "r4", { n: "Test", [col.id]: doing });
    const groups = boardGroups(t, col).map((g) => [g.option?.name ?? "No value", names(t, g.rows)]);
    expect(groups).toEqual([
      ["No value", ["Plan", "Ship"]],
      ["To do", []],
      ["Doing", ["Build", "Test"]],
      ["Done", []],
    ]);
  });

  it("sorts choices in the order they're listed, blanks last", () => {
    const t = setColumnType(table(), "w", "select");
    expect(names(t, sortedRows({ ...t, sort: { col: "w", dir: "asc" } }))).toEqual(["Plan", "Build", "Ship"]);
  });

  it("deleting a choice leaves its rows with no value", () => {
    const t = setColumnType(table(), "w", "select");
    const out = removeOption(t, "w", t.columns[1].options![0].id);
    expect(out.rows[0].cells.w).toBe("");
    expect(out.rows[1].cells.w).toBe(t.rows[1].cells.w);
  });

  it("names a card by the first text column", () => {
    expect(titleColumn({ ...table(), columns: [{ id: "d", name: "Done", type: "checkbox" }, { id: "n", name: "Name", type: "text" }] })!.id).toBe("n");
  });

  it("is searched by a choice's name, not its id", () => {
    const t = setColumnType(table(), "w", "select");
    const text = pageText({ kind: "doc", blocks: [{ id: "b", type: "dataTable", props: { data: JSON.stringify(t) }, children: [] }] } as any);
    expect(text).toContain("Build Now");
    expect(text).not.toContain(t.columns[1].options![0].id);
  });

  it("keeps choices added on two devices at once, and the view", () => {
    const block = (t: TableData) => ({ id: "b", type: "dataTable", props: { data: JSON.stringify(t) }, children: [] });
    const base = addStatusColumn(table());
    const col = groupColumn(base)!;
    const withOption = (t: TableData, id: string, name: string, row: string) =>
      setCell({ ...t, columns: t.columns.map((c) => (c.id === col.id ? { ...c, options: [...c.options!, { id, name, color: "red" }] } : c)) }, row, col.id, id);
    const local = { ...withOption(base, "a", "Blocked", "r1"), view: "board" as const };
    const remote = withOption(base, "z", "Review", "r2");
    const out = readTable(mergeBlocks([block(base)], [block(local)], [block(remote)])[0].props.data)!;
    const merged = groupColumn(out)!;
    expect(out.view).toBe("board");
    expect(out.rows.slice(0, 2).map((r) => cellText(merged, r.cells[col.id]))).toEqual(["Blocked", "Review"]);
  });
});
