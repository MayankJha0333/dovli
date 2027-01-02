import { addRow, removeColumn, removeRow, setCell, setColumnType, sortedRows, updateColumn, type ColumnType } from "@dovli/core";
import { cn, Icon, MenuCheckboxItem, MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger, type IconName } from "@dovli/ui";
import { stopEditorKeys } from "../shared";
import { Cell } from "./fields";
import type { ViewProps } from "./views";

const TYPE_INFO: Record<ColumnType, { label: string; icon: IconName }> = {
  text: { label: "Text", icon: "outline" },
  number: { label: "Number", icon: "hash" },
  date: { label: "Date", icon: "clock" },
  checkbox: { label: "Tick box", icon: "check" },
  select: { label: "Choice", icon: "tag" },
};

export function TableGrid({ table, editable, update }: ViewProps) {
  const addColumn = () => update((t) => ({ ...t, columns: [...t.columns, { id: Math.random().toString(36).slice(2, 8), name: `Column ${t.columns.length + 1}`, type: "text" }] }));
  const setSort = (col: string, dir: "asc" | "desc" | null) => update((t) => ({ ...t, sort: dir ? { col, dir } : null }));
  const rows = sortedRows(table);

  return (
    <div className="w-full overflow-x-auto rounded-md shadow-[inset_0_0_0_1px_var(--d-line)]">
      <table className="w-full min-w-[420px] border-collapse text-left">
        <thead>
          <tr className="bg-well">
            {table.columns.map((c) => {
              const sorted = table.sort?.col === c.id ? table.sort.dir : null;
              return (
                <th key={c.id} scope="col" className="border-b border-r border-line p-0 font-medium last:border-r-0" aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}>
                  <div className="flex h-9 items-center gap-1 pl-1.5 pr-1">
                    <MenuRoot>
                      <MenuTrigger asChild disabled={!editable}>
                        <button type="button" className="grid size-6 flex-none place-items-center rounded-xs text-ink-3 hover:bg-hover hover:text-ink" aria-label={`${c.name} column options`}>
                          <Icon name={TYPE_INFO[c.type]?.icon ?? "outline"} size={13} />
                        </button>
                      </MenuTrigger>
                      <MenuContent align="start">
                        <MenuLabel>Column type</MenuLabel>
                        {(Object.keys(TYPE_INFO) as ColumnType[]).map((type) => (
                          <MenuCheckboxItem key={type} checked={c.type === type} onCheckedChange={() => update((t) => setColumnType(t, c.id, type))}>
                            {TYPE_INFO[type].label}
                          </MenuCheckboxItem>
                        ))}
                        <MenuSeparator />
                        <MenuItem icon="arrowUp" onSelect={() => setSort(c.id, "asc")}>
                          Sort ascending
                        </MenuItem>
                        <MenuItem icon="arrowDown" onSelect={() => setSort(c.id, "desc")}>
                          Sort descending
                        </MenuItem>
                        {table.sort && (
                          <MenuItem icon="close" onSelect={() => setSort(c.id, null)}>
                            Stop sorting
                          </MenuItem>
                        )}
                        <MenuSeparator />
                        <MenuItem icon="trash" danger disabled={table.columns.length <= 1} onSelect={() => update((t) => removeColumn(t, c.id))}>
                          Delete column
                        </MenuItem>
                      </MenuContent>
                    </MenuRoot>
                    <input
                      aria-label="Column name"
                      value={c.name}
                      disabled={!editable}
                      onKeyDown={stopEditorKeys}
                      onChange={(e) => update((t) => updateColumn(t, c.id, { name: e.target.value }))}
                      className="h-7 min-w-0 flex-1 rounded-xs border-0 bg-transparent px-1 text-sm font-semibold text-ink-2 outline-none focus:bg-panel"
                    />
                    <button
                      type="button"
                      onClick={() => setSort(c.id, sorted === "asc" ? "desc" : sorted === "desc" ? null : "asc")}
                      className={cn("grid size-6 flex-none place-items-center rounded-xs hover:bg-hover", sorted ? "text-accent" : "text-ink-4")}
                      aria-label={`Sort by ${c.name}`}
                      title="Sort"
                    >
                      <Icon name={sorted === "desc" ? "arrowDown" : "arrowUp"} size={12} />
                    </button>
                  </div>
                </th>
              );
            })}
            {editable && (
              <th className="w-9 border-b border-line p-0" data-print="hide">
                <button type="button" onClick={addColumn} className="grid h-9 w-9 place-items-center text-ink-3 hover:bg-hover hover:text-ink" aria-label="Add column" title="Add column">
                  <Icon name="plus" size={14} />
                </button>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} className="group/row">
              {table.columns.map((c) => (
                <td key={c.id} className="border-b border-r border-line p-0 last:border-r-0">
                  <Cell col={c} value={r.cells[c.id]} editable={editable} update={update} label={`${c.name}, row ${i + 1}`} onChange={(v) => update((t) => setCell(t, r.id, c.id, v))} />
                </td>
              ))}
              {editable && (
                <td className="w-9 border-b border-line p-0" data-print="hide">
                  <button
                    type="button"
                    onClick={() => update((t) => removeRow(t, r.id))}
                    className="grid h-9 w-9 place-items-center text-ink-4 opacity-0 hover:text-danger focus-visible:opacity-100 group-hover/row:opacity-100"
                    aria-label={`Delete row ${i + 1}`}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {editable && (
        <button type="button" onClick={() => update((t) => addRow(t))} data-print="hide" className="flex h-9 w-full items-center gap-2 px-3 text-sm text-ink-3 hover:bg-hover hover:text-ink">
          <Icon name="plus" size={13} />
          New row
        </button>
      )}
    </div>
  );
}
