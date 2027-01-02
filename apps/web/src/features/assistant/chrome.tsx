// The parts both assistant panels are built from (beside a note, AssistantPanel.tsx; beside a
// whiteboard, BoardAssistant.tsx), so the two look and behave as one assistant: the header that says
// what it's working on and with which AI, the starting screen, the messages, and the message box.

import type { KeyboardEvent, ReactNode, Ref } from "react";
import { Icon, Segmented, Spinner, cn, type IconName } from "@dovli/ui";
import { settings, useSettings } from "@/lib/settings";
import { ModelChip } from "./ModelChip";

/* ---------------------------------------------------------------- the header */

export function PanelHeader({ title, actions, context }: { title: string; actions: ReactNode; context?: { mark: ReactNode; name: string; kind: string } }) {
  return (
    <header className="flex-none border-b border-line px-3 pb-2.5 pt-2.5">
      <div className="flex h-8 items-center gap-0.5">
        <h2 className="m-0 min-w-0 flex-1 truncate pl-1 text-lg font-bold tracking-tight text-ink">{title}</h2>
        {actions}
      </div>
      {context && (
        <div className="mt-2 flex items-center gap-2.5 pl-1">
          <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-[11px] bg-panel font-serif text-lg text-ink-2 shadow-sm">
            {context.mark}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-base font-semibold leading-5 text-ink">
              <span className="sr-only">Working on </span>
              {context.name}
            </span>
            <span className="flex h-5 min-w-0 items-center gap-1 text-xs text-ink-3">
              <span className="flex-none">{context.kind}</span>
              <ModelChip />
            </span>
          </span>
        </div>
      )}
    </header>
  );
}

/* ---------------------------------------------------------------- nothing asked yet */

export interface Starter {
  icon: IconName;
  /** What the button says. */
  name: string;
  /** The whole request, when the name is shorter than it. */
  title?: string;
  /** A line under the name, for the one offered first. */
  hint?: string;
  run: () => void;
}

export interface StarterGroup {
  label: string;
  /** Short names sit two to a row; whole questions take a row each. */
  layout: "tiles" | "rows";
  items: Starter[];
}

const tap = "transition-[box-shadow,transform,background-color] duration-150 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function Starters({ mark, title, about, first, groups, children }: { mark?: ReactNode; title: string; about: string; first: Starter[]; groups: StarterGroup[]; children?: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col justify-end gap-4 px-0.5 pt-6">
      <div className="bchat-in">
        {mark}
        <h3 className="m-0 text-balance text-xl font-semibold tracking-tight text-ink">{title}</h3>
        <p className="m-0 mt-1 text-pretty text-sm tabular-nums text-ink-3">{about}</p>
      </div>
      {children}
      {first.length > 0 && (
        <div className="bchat-in flex flex-col gap-1.5" style={{ animationDelay: "40ms" }}>
          {first.map((s) => (
            <button key={s.name} type="button" title={s.title} onClick={s.run} className={cn("group/first flex w-full items-center gap-3 rounded-[14px] bg-panel p-3 text-left shadow-sm", tap)}>
              <span className="grid size-9 flex-none place-items-center rounded-[10px] bg-accent text-accent-ink">
                <Icon name={s.icon} size={17} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base font-semibold text-ink">{s.name}</span>
                {s.hint && <span className="text-xs text-ink-3">{s.hint}</span>}
              </span>
              <Icon name="arrowRight" size={14} className="flex-none text-ink-4 transition-transform group-hover/first:translate-x-0.5" />
            </button>
          ))}
        </div>
      )}
      {groups
        .filter((g) => g.items.length)
        .map((g, i) => (
          <section key={g.label} className="bchat-in" style={{ animationDelay: `${80 + i * 40}ms` }}>
            <h4 className="label-text m-0 mb-1.5 px-0.5">{g.label}</h4>
            <div className={g.layout === "tiles" ? "grid grid-cols-2 gap-1.5" : "flex flex-col divide-y divide-line overflow-hidden rounded-[14px] bg-panel shadow-sm"}>
              {g.items.map((s, n) => (
                <button
                  key={s.name}
                  type="button"
                  title={s.title}
                  onClick={s.run}
                  className={cn(
                    "flex min-h-10 items-center gap-2.5 px-3 py-2 text-left text-sm font-medium text-ink",
                    g.layout === "tiles"
                      ? cn("rounded-md bg-panel shadow-sm", tap, n === g.items.length - 1 && n % 2 === 0 && "col-span-2")
                      : "transition-colors hover:bg-hover focus-visible:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
                  )}
                >
                  <Icon name={s.icon} size={15} className="flex-none text-accent" />
                  <span className="min-w-0 flex-1">{s.name}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}

/* ---------------------------------------------------------------- messages */

/** What the person said. */
export function Mine({ children, quote }: { children: ReactNode; quote?: string }) {
  return (
    <div className="bchat-in flex justify-end pt-1">
      <div className="max-w-[88%] break-words rounded-[14px] rounded-br-[4px] bg-active px-3 py-2 text-base text-ink">
        {quote && <div className="mb-1.5 line-clamp-3 whitespace-pre-wrap rounded-[8px] bg-panel px-2 py-1 text-xs text-ink-3">“{quote}”</div>}
        <span className="whitespace-pre-wrap">{children}</span>
      </div>
    </div>
  );
}

/** A request that failed: what happened, and what's still safe. */
export function Problem({ children, note, actions }: { children: ReactNode; note?: string; actions?: ReactNode }) {
  return (
    <div className="bchat-in flex gap-2.5 rounded-[14px] bg-danger-soft p-3">
      <Icon name="alert" size={15} className="mt-0.5 flex-none text-danger" />
      <div className="min-w-0 flex-1 break-words text-sm text-ink">
        <div className="font-medium">{children}</div>
        {note && <p className="m-0 mt-1 text-xs text-ink-2">{note}</p>}
        {actions && <div className="mt-2.5 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/** Working, with nothing to show yet. */
export function Thinking({ label = "Thinking" }: { label?: string }) {
  return (
    <span className="flex items-center gap-2 text-sm text-ink-3" role="status">
      <span className="inline-flex gap-[3px]" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className="assistant-dot size-[5px] rounded-full bg-accent" style={{ animationDelay: `${i * 160}ms` }} />
        ))}
      </span>
      <span className="min-w-0">{label}</span>
    </span>
  );
}

/* ---------------------------------------------------------------- the message box */

const MODES = {
  suggest: { note: "You apply changes", full: "You check changes before they're made." },
  edit: { note: "Applies at once", full: "Changes are made straight away. Undo any time." },
};

export function Composer({
  inputRef,
  value,
  onChange,
  onKeyDown,
  onSubmit,
  placeholder,
  maxLength,
  busy,
  children,
}: {
  inputRef: Ref<HTMLTextAreaElement>;
  value: string;
  onChange: (v: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSubmit: () => void;
  placeholder: string;
  maxLength: number;
  busy: boolean;
  /** What goes with the next message: the selected text, an offer about the page. */
  children?: ReactNode;
}) {
  const mode = useSettings((s) => s.assistantMode);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="assistant-box rounded-[14px] bg-panel shadow-sm"
    >
      {children}
      <label htmlFor="assistant-input" className="sr-only">
        Message the assistant
      </label>
      <textarea
        id="assistant-input"
        ref={inputRef}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        maxLength={maxLength}
        placeholder={placeholder}
        className="block max-h-[180px] w-full resize-none border-0 bg-transparent px-3 pb-2 pt-3 text-base text-ink caret-accent outline-none placeholder:text-ink-4 focus-visible:outline-none"
      />
      <div className="flex items-center gap-2 px-2 pb-2">
        <Segmented
          label="Assistant mode"
          value={mode}
          onValueChange={(v) => settings.set({ assistantMode: v })}
          options={[
            { value: "suggest", label: "Suggest" },
            { value: "edit", label: "Edit" },
          ]}
          className="flex-none shadow-none [&_button]:h-6 [&_button]:px-2.5 [&_button]:text-xs"
        />
        <span className="min-w-0 flex-1 truncate text-right text-xs text-ink-3" title={MODES[mode].full}>
          {value.includes("\n") || value.length > 40 ? <span className="[@media(hover:none)]:hidden">⇧↵ new line</span> : MODES[mode].note}
        </span>
        <button
          type="submit"
          disabled={!value.trim() || busy}
          aria-label="Send"
          title="Send (Enter)"
          className="assistant-send grid size-8 flex-none place-items-center rounded-[10px] bg-accent text-accent-ink hover:brightness-110 disabled:bg-well disabled:text-ink-4"
        >
          {busy ? <Spinner label="Working" className="size-3.5" /> : <Icon name="arrowUp" size={16} />}
        </button>
      </div>
    </form>
  );
}
