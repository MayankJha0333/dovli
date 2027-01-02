// The floating "Assistant" button at the bottom right of the page area, like Craft's.
// It opens the assistant panel beside the page (also ⌘J). Summaries and reviews are still in the
// page menu and the Info panel.

import { Icon, modKey } from "@dovli/ui";
import { assistant } from "@/lib/assistant";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { DiagramHint, useTextDiagram } from "@/features/assistant/DiagramHint";

export function AssistantButton() {
  const page = useStore((s) => (s.route.name === "page" ? s.pages[s.route.id] : undefined));
  const hidden = useUI((s) => !!s.presenting || s.assistant);
  const diagram = useTextDiagram(page);
  if (!page || page.kind !== "doc" || page.deletedAt || hidden) return null;

  return (
    <div data-print="hide" className="pointer-events-none absolute bottom-4 right-4 z-30 flex flex-col items-end gap-2 max-[860px]:bottom-[calc(16px+env(safe-area-inset-bottom))]">
      {/* A diagram drawn with text in this page: offer to make it a real flowchart. */}
      {diagram && <DiagramHint key={diagram.id} diagram={diagram} />}
      <button
        type="button"
        onClick={() => assistant.toggle(true)}
        title={`Assistant (${modKey()}J)`}
        className="pointer-events-auto flex h-10 items-center gap-2 rounded-full pl-3.5 pr-2 text-base font-semibold text-ink shadow-pop surface-raised transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent max-[640px]:size-11 max-[640px]:justify-center max-[640px]:px-0"
      >
        <Icon name="sparkles" size={16} className="text-accent" />
        <span className="max-[640px]:sr-only">Assistant</span>
        <span aria-hidden="true" className="rounded-full bg-well px-2 py-0.5 text-2xs font-semibold text-ink-3 max-[640px]:hidden">
          {modKey()}J
        </span>
      </button>
    </div>
  );
}
