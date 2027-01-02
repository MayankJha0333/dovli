import type { ComponentType } from "react";
import type { TableData, TableViewId } from "@dovli/core";
import type { IconName } from "@dovli/ui";
import { BoardView } from "./BoardView";
import type { Update } from "./fields";
import { GalleryView } from "./GalleryView";
import { TableGrid } from "./TableGrid";

export interface ViewProps {
  table: TableData;
  update: Update;
  editable: boolean;
}

/** Every way of showing a table's rows. A new one is added here and to TABLE_VIEW_IDS. */
export const TABLE_VIEWS: Record<TableViewId, { label: string; icon: IconName; View: ComponentType<ViewProps> }> = {
  table: { label: "Table", icon: "table", View: TableGrid },
  board: { label: "Board", icon: "viewCards", View: BoardView },
  gallery: { label: "Gallery", icon: "viewGrid", View: GalleryView },
};
