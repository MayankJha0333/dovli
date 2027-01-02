import { useState } from "react";
import { STYLE_FILTERS, findStyles, styleVars, type PageStyle, type StyleFilter } from "@dovli/theme";
import { Dialog, Icon, IconInput, cn } from "@dovli/ui";
import { store, useStore } from "@/lib/store";
import { ui, useUI } from "@/lib/ui";

function StyleCard({ s, selected, onPick }: { s: PageStyle | null; selected: boolean; onPick: () => void }) {
  const name = s ? s.name : "Plain";
  return (
    <button type="button" onClick={onPick} aria-pressed={selected} className="group flex min-w-0 flex-col gap-2 text-left text-ink">
      <span
        aria-hidden="true"
        style={s ? (styleVars(s) as any) : undefined}
        className={cn(
          "relative block aspect-[4/5] overflow-hidden rounded-lg transition-[transform,box-shadow] duration-200 ease-out group-hover:-translate-y-[3px]",
          s ? "shadow-[0_0_0_1px_rgba(0,0,0,0.06)] group-hover:shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_12px_28px_rgba(0,0,0,0.16)]" : "bg-well shadow-[inset_0_0_0_1px_var(--d-line)]",
          selected && "shadow-[0_0_0_2.5px_var(--d-accent),0_0_0_5px_var(--d-accent-soft)] group-hover:shadow-[0_0_0_2.5px_var(--d-accent),0_0_0_5px_var(--d-accent-soft)]",
        )}
      >
        {/* The backdrop drawn at twice the size and halved, so its art keeps the proportions it has behind a page. */}
        {s && <span className="absolute left-0 top-0 h-[200%] w-[200%] origin-top-left scale-50 [background:var(--s-backdrop)]" />}
        <span
          className="absolute inset-x-[15%] bottom-0 top-[22%] flex flex-col gap-[5px] rounded-t-[8px] p-[10px] shadow-[0_6px_20px_rgba(0,0,0,0.2)]"
          style={{ background: s ? "var(--s-paper)" : "var(--d-panel)", color: s ? "var(--s-ink)" : "var(--d-ink)" }}
        >
          <span className="mb-0.5 line-clamp-2 text-[14px] leading-[1.1]" style={{ fontFamily: "var(--title-font, var(--d-font-display))", fontStyle: "var(--title-style, normal)", fontWeight: "var(--title-weight, 600)" as any, letterSpacing: "var(--d-display-tracking)" }}>
            {name}
          </span>
          <i className="h-[3px] flex-none rounded-[2px] bg-current opacity-25" />
          <i className="h-[3px] w-4/5 flex-none rounded-[2px] bg-current opacity-25" />
          <span className="flex items-center gap-1">
            <i className="size-[7px] flex-none rounded-[2px]" style={{ background: s ? "var(--s-accent)" : "var(--d-accent)" }} />
            <i className="h-[3px] w-3/5 rounded-[2px] bg-current opacity-25" />
          </span>
          <span className="flex flex-col gap-1 rounded-[4px] p-[5px]" style={{ background: "color-mix(in srgb, currentColor 7%, transparent)" }}>
            <i className="h-[3px] w-[85%] rounded-[2px] bg-current opacity-30" />
            <i className="h-[3px] w-1/2 rounded-[2px] bg-current opacity-30" />
          </span>
          <i className="h-[3px] w-2/5 flex-none rounded-[2px]" style={{ background: s ? "var(--s-accent)" : "var(--d-accent)" }} />
        </span>
        {selected && (
          <span className="absolute right-[9px] top-[9px] grid size-[22px] place-items-center rounded-full bg-accent text-accent-ink shadow-sm">
            <Icon name="check" size={13} />
          </span>
        )}
      </span>
      <span className={cn("px-0.5 text-sm font-medium", selected && "text-accent")}>{name}</span>
    </button>
  );
}

/** Pick how a page looks: a backdrop behind it, paper, ink, accent and title font. */
export function StyleGallery() {
  const id = useUI((s) => s.styleFor);
  const page = useStore((s) => (id ? s.pages[id] : undefined));
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<StyleFilter>("all");
  const term = q.trim().toLowerCase();
  const list = findStyles(q, filter);
  const showPlain = filter === "all" && (!term || "plain original default white".includes(term));
  const pick = (style: string | undefined) => page && store.updatePage(page.id, { style });

  return (
    <Dialog open={!!page} onOpenChange={(o) => !o && ui.set({ styleFor: null })} title="Page style" description="Changes only this page. Your app theme stays the same." size="lg">
      <IconInput icon="search" placeholder="Search styles, like blue or flowers" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search styles" />
      <div role="group" aria-label="Kind of style" className="mt-2.5 flex flex-wrap gap-1.5">
        {STYLE_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn("h-8 rounded-full px-3.5 text-sm transition-colors", filter === f.id ? "bg-active font-semibold text-ink shadow-[inset_0_0_0_0.5px_var(--d-line-strong)]" : "bg-well text-ink-2 hover:bg-hover hover:text-ink")}
          >
            {f.label}
          </button>
        ))}
      </div>
      {showPlain || list.length ? (
        <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-4 gap-y-5 max-[640px]:grid-cols-2">
          {showPlain && <StyleCard s={null} selected={!page?.style} onPick={() => pick(undefined)} />}
          {list.map((s) => (
            <StyleCard key={s.id} s={s} selected={page?.style === s.id} onPick={() => pick(s.id)} />
          ))}
        </div>
      ) : (
        <p className="m-0 py-8 text-center text-ink-2">No styles match “{q}”.</p>
      )}
    </Dialog>
  );
}
