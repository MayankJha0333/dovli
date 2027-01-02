import { useRef, useState } from "react";
import { Button, Icon, Switch, cn } from "@dovli/ui";
import { moveItem } from "@/lib/order";
import { settings, useSettings } from "@/lib/settings";
import { isDefaultSidebar, resolveSidebar, sectionInfo, setSectionShown, type SidebarSection } from "@/lib/sidebarSections";
import { useDragOrder } from "@/lib/useDragOrder";

const save = (list: SidebarSection[]) => settings.set({ sidebarSections: isDefaultSidebar(list) ? undefined : list });
const current = () => resolveSidebar(settings.get().sidebarSections);

/** Which sections the sidebar shows, and in what order. Changes show in the sidebar at once. */
export function SidebarSettings() {
  const list = resolveSidebar(useSettings((s) => s.sidebarSections));
  const [said, setSaid] = useState("");
  const ref = useRef<HTMLUListElement>(null);
  const move = (from: number, to: number) => {
    const now = current();
    const next = moveItem(now, from, to);
    save(next);
    const id = now[from].id;
    setSaid(`${sectionInfo(id).label} moved to position ${next.findIndex((s) => s.id === id) + 1} of ${next.length}`);
  };
  const drag = useDragOrder(ref, "y", move);

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm text-ink-3">
        Drag to reorder, or focus a handle and press the up and down arrows. Anything you hide is still in search, and Settings stays at the foot of the sidebar. Saved on this device.
      </p>
      <ul ref={ref} aria-label="Sidebar sections" className="m-0 flex list-none flex-col gap-1 p-0">
        {list.map((s, i) => {
          const info = sectionInfo(s.id);
          return (
            <li
              key={s.id}
              data-order-item
              className={cn(
                "flex min-h-12 items-center gap-2.5 rounded-md bg-well pl-1.5 pr-3 transition-shadow",
                drag.dragging === i && "relative z-10 bg-panel shadow-pop",
              )}
            >
              <button
                type="button"
                aria-label={`Move ${info.label}`}
                onPointerDown={drag.start(i)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  const handle = e.currentTarget;
                  move(i, i + (e.key === "ArrowUp" ? -1 : 1));
                  requestAnimationFrame(() => handle.focus());
                }}
                className="grid size-8 flex-none cursor-grab touch-none place-items-center rounded-sm text-ink-4 hover:bg-hover hover:text-ink-2 active:cursor-grabbing"
              >
                <Icon name="grip" size={14} />
              </button>
              <Icon name={info.icon} size={16} className={cn("flex-none", s.shown ? "text-ink-2" : "text-ink-4")} />
              <span className="flex min-w-0 flex-1 flex-col py-1.5">
                <span className={cn("truncate text-base font-medium", s.shown ? "text-ink" : "text-ink-3")}>{info.label}</span>
                {info.hint && <span className="text-xs leading-snug text-ink-3">{info.hint}</span>}
              </span>
              {!info.required && <Switch label={`Show ${info.label}`} checked={s.shown} onCheckedChange={(v) => save(setSectionShown(current(), s.id, v))} />}
            </li>
          );
        })}
      </ul>
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={isDefaultSidebar(list)}
        onClick={() => {
          settings.set({ sidebarSections: undefined });
          setSaid("Sidebar reset to default");
        }}
      >
        Reset to default
      </Button>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
