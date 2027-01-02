import { useEffect, useMemo, useRef, useState } from "react";
import { createReactBlockSpec } from "@blocknote/react";
import { nanoid } from "nanoid";
import { cellText, groupColumn, readTable, sortedRows, TABLE_VIEW_IDS, viewOf, type TableData } from "@dovli/core";
import { Icon, MenuCheckboxItem, MenuContent, MenuRoot, MenuTrigger, Segmented } from "@dovli/ui";
import { debounce } from "./shared";
import type { Update } from "./table/fields";
import { TABLE_VIEWS } from "./table/views";

// A simple table with typed columns (text, number, date, tick box, choice) that sorts by any column
// and can show its rows as a table, a board or a gallery (see table/views.ts).
// The default "Table" block stays available for free-form grids; this one is for lists of things.

export function newTable(): TableData {
  const a = nanoid(6);
  const b = nanoid(6);
  const c = nanoid(6);
  return {
    columns: [
      { id: a, name: "Name", type: "text" },
      { id: b, name: "Done", type: "checkbox" },
      { id: c, name: "Due", type: "date" },
    ],
    rows: [
      { id: nanoid(6), cells: { [a]: "", [b]: false, [c]: "" } },
      { id: nanoid(6), cells: { [a]: "", [b]: false, [c]: "" } },
    ],
    sort: null,
  };
}

const parseTable = (raw: string): TableData => readTable(raw) ?? newTable();

/** The rows written out as an ordinary table, for exports and paper. */
function PlainTable({ table }: { table: TableData }) {
  return (
    <table>
      <thead>
        <tr>
          {table.columns.map((c) => (
            <th key={c.id}>{c.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sortedRows(table).map((r) => (
          <tr key={r.id}>
            {table.columns.map((c) => (
              <td key={c.id}>{cellText(c, r.cells[c.id])}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ViewBar({ table, update }: { table: TableData; update: Update }) {
  const view = viewOf(table);
  const group = groupColumn(table);
  const choices = table.columns.filter((c) => c.type === "select");
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 pb-1.5" data-print="hide">
      <Segmented
        label="Show as"
        value={view}
        onValueChange={(v) => update((t) => ({ ...t, view: v }))}
        options={TABLE_VIEW_IDS.map((id) => ({ value: id, label: TABLE_VIEWS[id].label, icon: TABLE_VIEWS[id].icon }))}
        className="!shadow-none"
      />
      {view === "board" && group && choices.length > 1 && (
        <MenuRoot>
          <MenuTrigger asChild>
            <button type="button" className="flex h-7 items-center gap-1.5 rounded-sm px-2 text-sm text-ink-3 hover:bg-hover hover:text-ink">
              Group by <span className="max-w-32 truncate font-medium text-ink">{group.name}</span>
              <Icon name="chevronDown" size={12} />
            </button>
          </MenuTrigger>
          <MenuContent>
            {choices.map((c) => (
              <MenuCheckboxItem key={c.id} checked={c.id === group.id} onCheckedChange={() => update((t) => ({ ...t, groupBy: c.id }))}>
                {c.name}
              </MenuCheckboxItem>
            ))}
          </MenuContent>
        </MenuRoot>
      )}
    </div>
  );
}

function DataTableView({ block, editor }: { block: any; editor: any }) {
  const raw: string = block.props.data;
  const [table, setTable] = useState<TableData>(() => parseTable(raw));
  const lastWritten = useRef(raw);
  const editable = editor.isEditable;

  // Undo/redo or a sync from another device changed the block: follow it.
  useEffect(() => {
    if (raw !== lastWritten.current) {
      lastWritten.current = raw;
      setTable(parseTable(raw));
    }
  }, [raw]);

  const write = useMemo(
    () =>
      debounce((t: TableData) => {
        const json = JSON.stringify(t);
        lastWritten.current = json;
        if (editor.getBlock(block.id)) editor.updateBlock(block.id, { props: { data: json } });
      }, 350),
    [editor, block.id],
  );

  const update: Update = (fn) => {
    setTable((t) => {
      const next = fn(t);
      write(next);
      return next;
    });
  };

  const view = viewOf(table);
  const { View } = TABLE_VIEWS[view];

  return (
    <div className="my-1.5 w-full min-w-0 font-sans" contentEditable={false}>
      {editable && <ViewBar table={table} update={update} />}
      {view === "table" ? (
        <View table={table} update={update} editable={editable} />
      ) : (
        <>
          <div data-print="hide">
            <View table={table} update={update} editable={editable} />
          </div>
          {/* On paper and in picture exports, a board or gallery is written as a table. */}
          <div className="dovli-print-table">
            <PlainTable table={table} />
          </div>
        </>
      )}
    </div>
  );
}

export const dataTableBlock = createReactBlockSpec(
  { type: "dataTable", propSchema: { data: { default: "" } }, content: "none" },
  {
    render: ({ block, editor }) => <DataTableView block={block} editor={editor} />,
    toExternalHTML: ({ block }) => <PlainTable table={parseTable(block.props.data)} />,
  },
);
