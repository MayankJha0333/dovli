import { useEffect, useRef, type KeyboardEvent } from "react";
import { Icon, IconButton, cn } from "@dovli/ui";
import { store, useStore } from "@/lib/store";
import { routeLabel } from "@/lib/tabs";
import { useDragOrder } from "@/lib/useDragOrder";

const focusTab = (id: string) =>
  requestAnimationFrame(() => (document.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(id)}"]`) ?? document.getElementById("main"))?.focus());

/** The open tabs, above the screen. Nothing at all with a single tab. */
export function TabStrip() {
  const tabs = useStore((s) => s.tabs);
  const pages = useStore((s) => s.pages);
  const list = useRef<HTMLDivElement>(null);
  const drag = useDragOrder(list, "x", store.moveTab);
  const many = tabs.list.length > 1;

  // The tab in front stays wholly in view, also when the window gets narrower.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const reveal = () => el.querySelector('[aria-selected="true"]')?.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
    reveal();
    const watch = new ResizeObserver(reveal);
    watch.observe(el);
    return () => watch.disconnect();
  }, [tabs.active, tabs.list.length, many]);

  if (!many) return null;

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const last = tabs.list.length - 1;
    const id = tabs.list[index].id;
    const to = e.key === "ArrowLeft" ? index - 1 : e.key === "ArrowRight" ? index + 1 : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (to !== null && !e.altKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      if (e.shiftKey) {
        store.moveTab(index, to);
        focusTab(id);
      } else {
        const next = tabs.list[(to + last + 1) % (last + 1)].id;
        store.selectTab(next);
        focusTab(next);
      }
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      store.closeTab(id);
      focusTab(store.get().tabs.active);
    }
  };

  return (
    <div data-print="hide" className="flex flex-none items-center gap-1 border-b border-line px-1.5 pt-[env(safe-area-inset-top)]">
      <div ref={list} role="tablist" aria-label="Open tabs" className="flex h-11 min-w-0 items-center gap-1 overflow-x-auto px-0.5 overscroll-x-contain [scrollbar-width:none]">
        {tabs.list.map((tab, i) => {
          const on = tab.id === tabs.active;
          const { title, mark, icon } = routeLabel(tab.route, pages);
          return (
            <div
              key={tab.id}
              role="presentation"
              data-order-item
              onPointerDown={(e) => e.pointerType !== "touch" && drag.start(i)(e)}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={(e) => e.button === 1 && store.closeTab(tab.id)}
              className={cn(
                "group/tab flex h-8 w-[200px] shrink items-center gap-0.5 rounded-md pr-1 text-sm transition-colors has-[[role=tab]:focus-visible]:ring-2 has-[[role=tab]:focus-visible]:ring-inset has-[[role=tab]:focus-visible]:ring-accent",
                on ? "min-w-[148px] bg-active text-active-ink" : "min-w-[108px] text-ink-3 hover:bg-hover hover:text-ink",
                drag.dragging === i && "relative z-10 shadow-pop",
              )}
            >
              <button
                type="button"
                role="tab"
                data-tab-id={tab.id}
                aria-selected={on}
                aria-controls="main"
                tabIndex={on ? 0 : -1}
                title={title}
                onClick={() => store.selectTab(tab.id)}
                onKeyDown={(e) => onKeyDown(e, i)}
                className={cn("flex h-full min-w-0 flex-1 items-center gap-2 rounded-md pl-2.5 text-left focus-visible:!outline-none", on && "font-semibold")}
              >
                <span aria-hidden="true" className="grid w-4 flex-none place-items-center font-serif">
                  {mark ?? (icon && <Icon name={icon} size={14} />)}
                </span>
                <span className="truncate">{title}</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label={`Close tab ${title}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => store.closeTab(tab.id)}
                className={cn(
                  "grid size-6 flex-none place-items-center rounded-sm opacity-0 transition-opacity hover:bg-hover group-hover/tab:opacity-100 group-focus-within/tab:opacity-100",
                  on && "opacity-100",
                )}
              >
                <Icon name="close" size={11} />
              </button>
            </div>
          );
        })}
      </div>
      <IconButton icon="plus" label="New tab" size="sm" className="flex-none" onClick={() => store.openTab({ name: "home" })} />
    </div>
  );
}
