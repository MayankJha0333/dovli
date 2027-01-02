// The sortable table's data: typed columns and rows, which the editor shows as a table, a board or a
// gallery. Everything here is plain data in, plain data out, so the editor, search and the exports
// read a cell the same way.

export type ColumnType = "text" | "number" | "date" | "checkbox" | "select";

/** One of the named choices of a "select" column. `color` is one of OPTION_COLORS. */
export interface SelectOption {
  id: string;
  name: string;
  color: string;
}

export interface TableColumn {
  id: string;
  name: string;
  type: ColumnType;
  /** The choices of a "select" column; its cells hold an option's id. */
  options?: SelectOption[];
}

export type CellValue = string | number | boolean | null;

export interface TableRow {
  id: string;
  cells: Record<string, CellValue>;
}

export const TABLE_VIEW_IDS = ["table", "board", "gallery"] as const;
export type TableViewId = (typeof TABLE_VIEW_IDS)[number];

export interface TableData {
  columns: TableColumn[];
  rows: TableRow[];
  sort: { col: string; dir: "asc" | "desc" } | null;
  /** How the rows are shown; a table when left out. */
  view?: TableViewId;
  /** The "select" column a board groups by. */
  groupBy?: string;
}

export const OPTION_COLORS = ["gray", "blue", "green", "yellow", "orange", "red", "pink", "purple", "brown"] as const;

const newId = () => Math.random().toString(36).slice(2, 8);

/** A saved table, or null when the text isn't one. */
export function readTable(raw: unknown): TableData | null {
  try {
    const d = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(d?.columns) && Array.isArray(d?.rows)) return { sort: null, ...d };
  } catch {
    /* not a table */
  }
  return null;
}

export const viewOf = (t: TableData): TableViewId => (t.view && TABLE_VIEW_IDS.includes(t.view) ? t.view : "table");

/** The chosen option of a "select" cell, if it still exists. */
export const optionOf = (col: TableColumn, value: unknown): SelectOption | undefined => col.options?.find((o) => o.id === value);

/** A cell as words: a choice's name, a tick mark, else the value as typed. */
export function cellText(col: TableColumn, value: unknown): string {
  if (col.type === "select") return optionOf(col, value)?.name ?? "";
  if (col.type === "checkbox") return value ? "✓" : "";
  return String(value ?? "");
}

const isBlank = (v: unknown) => v === "" || v === null || v === undefined;

function compare(col: TableColumn, a: unknown, b: unknown): number {
  // Choices sort in the order they're listed, not by name.
  if (col.type === "select") {
    const at = (v: unknown) => col.options?.findIndex((o) => o.id === v) ?? -1;
    const [i, j] = [at(a), at(b)];
    if (i < 0 && j < 0) return 0;
    if (i < 0) return 1;
    if (j < 0) return -1;
    return i - j;
  }
  if (isBlank(a) && isBlank(b)) return 0;
  if (isBlank(a)) return 1; // blanks last
  if (isBlank(b)) return -1;
  if (col.type === "number") return Number(a) - Number(b);
  if (col.type === "checkbox") return Number(!!b) - Number(!!a);
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

export function sortedRows(t: TableData): TableRow[] {
  const col = t.sort && t.columns.find((c) => c.id === t.sort!.col);
  if (!col) return t.rows;
  const dir = t.sort!.dir === "asc" ? 1 : -1;
  return [...t.rows].sort((x, y) => dir * compare(col, x.cells[col.id], y.cells[col.id]));
}

export const setCell = (t: TableData, rowId: string, colId: string, value: CellValue): TableData => ({
  ...t,
  rows: t.rows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: value } } : r)),
});

/** Add an empty row, with `cells` already filled in. */
export function addRow(t: TableData, id: string = newId(), cells: TableRow["cells"] = {}): TableData {
  const empty = Object.fromEntries(t.columns.map((c) => [c.id, c.type === "checkbox" ? false : ""]));
  return { ...t, rows: [...t.rows, { id, cells: { ...empty, ...cells } }] };
}

export const removeRow = (t: TableData, id: string): TableData => ({ ...t, rows: t.rows.filter((r) => r.id !== id) });

export const updateColumn = (t: TableData, colId: string, change: Partial<TableColumn>): TableData => ({
  ...t,
  columns: t.columns.map((c) => (c.id === colId ? { ...c, ...change } : c)),
});

export function removeColumn(t: TableData, id: string): TableData {
  return {
    ...t,
    columns: t.columns.filter((c) => c.id !== id),
    sort: t.sort?.col === id ? null : t.sort,
    rows: t.rows.map((r) => {
      const { [id]: _gone, ...cells } = r.cells;
      return { ...r, cells };
    }),
  };
}

/** A choice with the first colour the list uses least. */
export function newOption(options: SelectOption[], name: string, id: string = newId()): SelectOption {
  const used = (color: string) => options.filter((o) => o.color === color).length;
  const color = [...OPTION_COLORS].sort((a, b) => used(a) - used(b))[0];
  return { id, name, color };
}

export const removeOption = (t: TableData, colId: string, optionId: string): TableData => ({
  ...t,
  columns: t.columns.map((c) => (c.id === colId ? { ...c, options: c.options?.filter((o) => o.id !== optionId) } : c)),
  rows: t.rows.map((r) => (r.cells[colId] === optionId ? { ...r, cells: { ...r.cells, [colId]: "" } } : r)),
});

/**
 * Change what a column holds, keeping what's in its cells: text becomes choices (one for each
 * different value) and choices become their names again.
 */
export function setColumnType(t: TableData, colId: string, type: ColumnType): TableData {
  const col = t.columns.find((c) => c.id === colId);
  if (!col || col.type === type) return t;
  const words = (v: CellValue | undefined): CellValue => {
    if (col.type === "select") return optionOf(col, v)?.name ?? "";
    return v === true ? "yes" : v === false ? "" : (v ?? "");
  };
  let options = col.options;
  let convert: (v: CellValue | undefined) => CellValue;
  if (type === "select") {
    const list = [...(options ?? [])];
    convert = (v) => {
      const name = String(words(v)).trim();
      if (!name) return "";
      let option = list.find((o) => o.name === name);
      if (!option) list.push((option = newOption(list, name)));
      return option.id;
    };
    options = list;
  } else if (type === "checkbox") convert = (v) => !!words(v);
  else convert = words;
  const rows = t.rows.map((r) => ({ ...r, cells: { ...r.cells, [colId]: convert(r.cells[colId]) } }));
  return { ...updateColumn(t, colId, { type, ...(options ? { options } : {}) }), rows };
}

/** The column a board groups by: the chosen one, else the first "select" column. */
export function groupColumn(t: TableData): TableColumn | undefined {
  const choices = t.columns.filter((c) => c.type === "select");
  return choices.find((c) => c.id === t.groupBy) ?? choices[0];
}

export const STATUS_OPTIONS: [name: string, color: string][] = [
  ["To do", "gray"],
  ["Doing", "blue"],
  ["Done", "green"],
];

/** Add a "Status" column (To do, Doing, Done) and group the board by it. */
export function addStatusColumn(t: TableData): TableData {
  const id = newId();
  const options = STATUS_OPTIONS.map(([name, color]) => ({ id: newId(), name, color }));
  return {
    ...t,
    groupBy: id,
    columns: [...t.columns, { id, name: "Status", type: "select", options }],
    rows: t.rows.map((r) => ({ ...r, cells: { ...r.cells, [id]: "" } })),
  };
}

export interface BoardGroup {
  /** Null for the rows with no value. */
  option: SelectOption | null;
  rows: TableRow[];
}

/** The board's columns: "No value" first, then one for each choice, each with its rows in sort order. */
export function boardGroups(t: TableData, col: TableColumn): BoardGroup[] {
  const rows = sortedRows(t);
  return [
    { option: null, rows: rows.filter((r) => !optionOf(col, r.cells[col.id])) },
    ...(col.options ?? []).map((option) => ({ option, rows: rows.filter((r) => r.cells[col.id] === option.id) })),
  ];
}

/** The column that names a row on its card: the first text column, else the first column. */
export const titleColumn = (t: TableData): TableColumn | undefined => t.columns.find((c) => c.type === "text") ?? t.columns[0];
