import type { ReactNode } from "react";
import { IconButton, cn, modKey } from "@dovli/ui";
import { settings, useSettings } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { ui } from "@/lib/ui";
import { newPage } from "@/features/pages/actions";

/**
 * The bar at the top of every view: the sidebar button (when the sidebar is hidden), + (new page)
 * and breadcrumbs on the left, actions on the right. The groups are Craft-style glass pills that look
 * the same in every theme (see chrome-pill in @dovli/ui), so a theme only changes the page, never the buttons.
 */
export function TopBar({
  crumbs,
  title,
  children,
  className,
  bareActions,
  showCrumbs = false,
}: {
  crumbs?: ReactNode;
  /** Shown in the bar itself, after the breadcrumbs (a whiteboard's icon, name and "Edited…"). */
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  bareActions?: boolean;
  /** Show the breadcrumbs on wide screens too (pages inside pages). Otherwise the view names itself. */
  showCrumbs?: boolean;
}) {
  const sidebarHidden = useSettings((s) => s.sidebarHidden);
  // With tabs above it, the bar is no longer the top of the screen.
  const tabbed = useStore((s) => s.tabs.list.length > 1);
  return (
    <header
      data-print="hide"
      className={cn(
        "relative z-20 flex h-14 flex-none items-center gap-2 px-3",
        !tabbed && "max-[860px]:pt-[env(safe-area-inset-top)]",
        className,
      )}
    >
      <IconButton icon="menu" label="Open sidebar" className="min-[861px]:hidden" onClick={() => ui.set({ nav: true })} />
      {sidebarHidden && (
        <IconButton
          icon="panelLeft"
          label="Show sidebar"
          shortcut={`${modKey()}\\`}
          className="flex-none !rounded-full chrome-pill max-[860px]:hidden"
          onClick={() => settings.set({ sidebarHidden: false })}
        />
      )}
      <IconButton icon="plus" label="New page" className="flex-none !rounded-full chrome-pill" onClick={() => newPage("doc")} />
      <nav
        aria-label="Breadcrumb"
        className={cn(
          "flex h-9 min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap px-1.5 chrome-pill empty:hidden",
          !showCrumbs && "min-[861px]:hidden",
          // With the name in the bar, the trail only holds the pages above; on a phone those are hidden, so the pill goes too.
          title && "flex-none max-[640px]:hidden",
        )}
      >
        {crumbs}
      </nav>
      {title && <div className="flex min-w-0 flex-1 items-center">{title}</div>}
      {bareActions ? (
        <div className="ml-auto flex flex-none items-center">{children}</div>
      ) : (
        <div className="ml-auto flex h-9 flex-none items-center gap-0.5 px-1 chrome-pill empty:hidden">{children}</div>
      )}
    </header>
  );
}

export function Crumb({ children, onClick, current }: { children: ReactNode; onClick?: () => void; current?: boolean }) {
  if (current)
    return (
      <span aria-current="page" className="flex min-w-0 items-center gap-1.5 truncate px-1.5 text-sm font-semibold text-ink">
        {children}
      </span>
    );
  return (
    <button type="button" onClick={onClick} className="flex min-w-0 items-center gap-1.5 truncate rounded-sm px-1.5 py-1 text-sm text-ink-3 hover:bg-hover hover:text-ink max-[640px]:hidden">
      {children}
    </button>
  );
}

export function CrumbSep() {
  return (
    <span aria-hidden="true" className="text-ink-4 max-[640px]:hidden">
      /
    </span>
  );
}
