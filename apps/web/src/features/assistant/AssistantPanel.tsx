// The assistant panel: a conversation beside the page, like Craft's Assistant.
// Ask about the page, or ask it to write, restructure or tidy it. In Suggest mode the changes
// appear as a card to check and apply; in Edit mode they're made straight away. Either way one
// Undo (or ⌘Z in the page) takes the whole change back.

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { displayTitle, timeAgo, type Page } from "@dovli/core";
import { Icon, IconButton, cn, modKey, type IconName } from "@dovli/ui";
import { assistant, readSelection, useAssistant, type Chat, type PageSelection, type Turn } from "@/lib/assistant";
import { byDay, pageFacts } from "@/lib/assistantView";
import { ChangesCard, PreparingCard, ReviewCard } from "./cards";
import { Composer, Mine, PanelHeader, Problem, Starters, Thinking, type Starter, type StarterGroup } from "./chrome";
import { DiagramHint, drawDiagram, useTextDiagram } from "./DiagramHint";
import { BoardAssistant } from "@/features/whiteboard/BoardAssistant";
import "@/features/whiteboard/tutor.css";
import { askBoard, drawNote } from "@/lib/boardActions";
import { useWide } from "@/features/whiteboard/TutorDock";
import { store, useStore } from "@/lib/store";
import { useActiveEditor, useUI } from "@/lib/ui";

/* ---------------------------------------------------------------- a little Markdown for replies */

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**"))
      out.push(
        <strong key={m.index} className="font-semibold text-ink">
          {t.slice(2, -2)}
        </strong>,
      );
    else if (t.startsWith("`"))
      out.push(
        <code key={m.index} className="rounded-xs bg-well px-1 py-px font-mono text-[0.92em] text-ink">
          {t.slice(1, -1)}
        </code>,
      );
    else out.push(<em key={m.index}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Paragraphs, bullet and numbered lists, headings as bold lines. Never HTML. */
function Rich({ text }: { text: string }) {
  const groups: { kind: "p" | "ul" | "ol"; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const kind = bullet ? "ul" : num ? "ol" : "p";
    const body = bullet?.[1] ?? num?.[1] ?? line.replace(/^#{1,6}\s+/, "");
    if (!line.trim()) {
      groups.push({ kind: "p", lines: [] });
      continue;
    }
    const prev = groups[groups.length - 1];
    if (prev && prev.kind === kind && (kind !== "p" || prev.lines.length)) prev.lines.push(/^#{1,6}\s/.test(line) ? `**${body}**` : body);
    else
      groups.push({
        kind,
        lines: [/^#{1,6}\s/.test(line) ? `**${body}**` : body],
      });
  }
  return (
    <div className="flex flex-col gap-2">
      {groups
        .filter((g) => g.lines.length)
        .map((g, i) =>
          g.kind === "p" ? (
            <p key={i} className="m-0">
              {g.lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(l)}
                </Fragment>
              ))}
            </p>
          ) : (
            (() => {
              const L = g.kind === "ul" ? "ul" : "ol";
              return (
                <L key={i} className={cn("m-0 flex flex-col gap-1 pl-5", g.kind === "ul" ? "list-disc" : "list-decimal")}>
                  {g.lines.map((l, j) => (
                    <li key={j}>{inline(l)}</li>
                  ))}
                </L>
              );
            })()
          ),
        )}
    </div>
  );
}

/* ---------------------------------------------------------------- messages */

/** One message. Beside a whiteboard too (BoardAssistant.tsx), for what the assistant did there. */
export function Message({ turn }: { turn: Turn }) {
  if (turn.role === "user") return <Mine quote={turn.quote}>{turn.text}</Mine>;
  if (turn.error) return <Problem note="Nothing in your notes was changed.">{turn.text}</Problem>;
  return (
    <div className="bchat-in min-w-0 break-words text-base leading-relaxed text-ink">
      {turn.text ? <Rich text={turn.text} /> : null}
      {turn.streaming ? (
        turn.preparing ? (
          <PreparingCard count={turn.preparing} review={turn.task === "review"} />
        ) : (
          <div className={turn.text ? "mt-2" : ""}>
            <Thinking label={!turn.text && turn.reading?.length ? `Reading ${turn.reading.map((t) => `“${t}”`).join(", ")}…` : turn.text ? "Writing" : "Thinking"} />
          </div>
        )
      ) : turn.review ? (
        <ReviewCard turn={turn} />
      ) : turn.changes?.length ? (
        <ChangesCard turn={turn} />
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- the selection */

/** Keep the assistant told about the text selected in the open page. */
function useTrackSelection(open: boolean) {
  const { editor, pageId } = useActiveEditor<any>();
  useEffect(() => {
    if (!open || !editor || !pageId) return;
    const read = () => {
      const sel = readSelection(editor, pageId);
      if (sel) assistant.setSelection(sel);
      else if (editor.isFocused?.()) assistant.setSelection(null); // clicked somewhere else in the page
    };
    read();
    return editor.onSelectionChange(read);
  }, [open, editor, pageId]);
}

// What the old "Ask AI" pop-up offered, plus the page-shaping ones. A trailing space means
// "finish the sentence first" (the box is filled in, not sent).
const FOR_SELECTION = [
  { label: "Improve", icon: "wand", text: "Improve the writing of this. Keep the meaning and roughly the same length." },
  { label: "Shorten", icon: "minus", text: "Make this shorter and more direct. Keep every key point." },
  { label: "Fix grammar", icon: "check", text: "Fix the spelling and grammar in this. Change nothing else." },
  { label: "Translate", icon: "translate", text: "Translate this into " },
  { label: "To-dos", icon: "checkbox", text: "Turn this into a to-do list" },
  { label: "Flowchart", icon: "board", text: "Make this into a flowchart and put it right after it" },
  { label: "Summarise", icon: "summary", text: "Summarise this in a few bullet points, right after it" },
] as const;

// Quick actions that fit what's selected. A trailing space fills in the box instead of sending.
type QuickAction = { label: string; icon: IconName; text: string };
const FOR_FLOWCHART: QuickAction[] = [
  { label: "Explain it", icon: "info", text: "Explain this flowchart in plain words, step by step." },
  { label: "Add a step", icon: "plus", text: "Add a step to this flowchart: " },
  { label: "Simplify", icon: "minus", text: "Simplify this flowchart: fewer, clearer boxes, the same meaning." },
  { label: "As a list", icon: "numberList", text: "Write this flowchart out as numbered steps right after it." },
];
const FOR_BLOCKS: QuickAction[] = [
  { label: "Explain", icon: "info", text: "Explain what this is about, in plain words." },
  { label: "Summarise", icon: "summary", text: "Summarise this in a few bullet points, right after it" },
  { label: "Rewrite", icon: "wand", text: "Rewrite this more clearly" },
];

function SelectionChip({ selection, onAsk }: { selection: PageSelection; onAsk: (text: string) => void }) {
  const actions: readonly QuickAction[] =
    selection.kind === "flowchart" ? FOR_FLOWCHART : selection.kind === "block" || selection.kind === "blocks" ? FOR_BLOCKS : FOR_SELECTION;
  const icon: IconName = selection.kind === "flowchart" ? "board" : selection.kind === "block" ? "page" : selection.kind === "blocks" ? "outline" : "alignLeft";
  const words = selection.text.split(/\s+/).filter(Boolean).length;
  return (
    <div className="mx-1.5 mt-1.5 rounded-[10px] bg-well p-2">
      <div className="flex items-center gap-1.5">
        <Icon name={icon} size={13} className="text-accent" />
        <span className="flex-1 text-xs font-semibold text-ink">{selection.label ?? `Selected text · ${words} ${words === 1 ? "word" : "words"}`}</span>
        <IconButton icon="close" label="Don't use the selection" size="xs" onClick={() => assistant.setSelection(null)} />
      </div>
      <p className="m-0 mt-0.5 line-clamp-2 whitespace-pre-wrap text-xs text-ink-3">{selection.preview ?? selection.text}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={() => onAsk(a.text)}
            className="flex h-7 items-center gap-1.5 rounded-full bg-panel px-2.5 text-xs font-medium text-ink-2 shadow-sm transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name={a.icon} size={11} className="text-accent" />
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- starting points */

function Start({ page, onPick }: { page: Page | undefined; onPick: (text: string) => void }) {
  const doc = page?.kind === "doc" && !page.deletedAt ? page : undefined;
  const empty = !doc?.blocks?.some((b: any) => (Array.isArray(b.content) ? b.content.length : b.type !== "paragraph"));
  const diagram = useTextDiagram(page);
  const ask = (name: string, icon: IconName, text: string): Starter => ({ name, icon, title: text.trim(), run: () => onPick(text) });

  let title = "What can I do for you?";
  let about = "I can find, make, style and tidy your pages, or answer a question.";
  let first: Starter[] = [];
  let groups: StarterGroup[] = [
    {
      // Each fills the box for you to finish.
      label: "Start a request",
      layout: "rows",
      items: [
        { ...ask("Find something in my notes", "search", "Find my notes about "), title: undefined },
        { ...ask("Make a new page", "pagePlus", "Make a new page about "), title: undefined },
        { ...ask("Change how Dovli looks", "palette", "Change the theme to "), title: undefined },
      ],
    },
  ];
  if (doc && empty) {
    title = "What should this page be?";
    about = "It's empty. Start from one of these, or say what you need.";
    first = [{ name: "Meeting notes", icon: "page", hint: "A template with agenda and actions", title: "Write a meeting notes template", run: () => onPick("Write a meeting notes template") }];
    groups = [
      {
        label: "Or start with",
        layout: "rows",
        items: [
          ask("A project plan", "outline", "Draft a project plan with goals, timeline and risks"),
          ask("A weekly planner", "checkbox", "Make a weekly planner with to-dos for each day"),
          ask("A blog post outline", "pencil", "Outline a blog post about "),
        ],
      },
    ];
  } else if (doc) {
    title = "How can I help with this page?";
    about = pageFacts(doc) || "Ask a question, or say what to change.";
    first = [
      ...(diagram ? [{ name: "Make it a real flowchart", icon: "board" as const, hint: "There's a diagram typed out as text", title: "Turn the text diagram into a real flowchart", run: () => drawDiagram(diagram) }] : []),
      { name: "Review this page", icon: "check", hint: "A score, and fixes you can pick", title: "Review this page and suggest fixes", run: () => void assistant.review("full") },
    ];
    groups = [
      {
        label: "Make sense of it",
        layout: "tiles",
        items: [
          ask("Summarise", "summary", "Summarise this page at the top"),
          ask("Action items", "checkbox", "Pull out the action items as to-dos"),
          // A new whiteboard inside this page, with the page drawn out on it.
          { name: "Draw it on a whiteboard", icon: "board", title: "Draw this page on a whiteboard", run: () => drawNote(doc) },
        ],
      },
      {
        label: "Change it",
        layout: "tiles",
        items: [
          ask("Tidy headings", "outline", "Tidy up the structure with clear headings"),
          ask("Make shorter", "minus", "Make it shorter and clearer"),
          ask("Translate to Hindi", "translate", "Translate this page to Hindi"),
        ],
      },
    ];
  }

  return <Starters title={title} about={about} first={first} groups={groups} />;
}

/* ---------------------------------------------------------------- history */

function History({ onClose }: { onClose: () => void }) {
  // Filtered here, not in the selector: a new list from every read would re-render without end.
  const chats = useAssistant((s) => s.chats).filter((c) => c.turns.length);
  const current = useAssistant((s) => s.current);
  const pages = useStore((s) => s.pages);
  return (
    <div className="flex flex-col gap-3 pt-3">
      {!chats.length && <p className="m-0 px-1 text-base text-ink-3">No conversations yet.</p>}
      {byDay<Chat>(chats).map((group) => (
        <section key={group.label}>
          <h3 className="label-text m-0 mb-1 px-1.5">{group.label}</h3>
          <div className="flex flex-col gap-0.5">
            {group.chats.map((c) => {
              const page = c.pageId ? pages[c.pageId] : null;
              return (
                <div key={c.id} className={cn("group/chat flex items-center rounded-md transition-colors", c.id === current ? "bg-active" : "hover:bg-hover")}>
                  <button
                    type="button"
                    aria-current={c.id === current || undefined}
                    onClick={() => {
                      assistant.openChat(c.id);
                      if (page && !page.deletedAt) store.navigate({ name: "page", id: page.id });
                      onClose();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 py-2 text-left focus-visible:ring-inset"
                  >
                    <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-[10px] bg-panel font-serif text-ink-2 shadow-sm">
                      {page ? page.mark : <Icon name="sparkles" size={14} />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-semibold text-ink">{c.title}</span>
                      <span className="flex gap-1.5 text-xs text-ink-3">
                        <span className="truncate">{page ? displayTitle(page) : "No page"}</span>
                        <span className="ml-auto flex-none tabular-nums">{timeAgo(c.updatedAt)}</span>
                      </span>
                    </span>
                  </button>
                  <IconButton
                    icon="trash"
                    label="Delete conversation"
                    size="sm"
                    className="mr-1 opacity-0 focus-visible:opacity-100 group-hover/chat:opacity-100 [@media(hover:none)]:opacity-100"
                    onClick={() => assistant.deleteChat(c.id)}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <p className="m-0 px-1.5 text-xs text-ink-3">Conversations from the last 30 days, kept on this device.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- the panel */

export function AssistantPanel() {
  const open = useUI((s) => s.assistant);

  const busy = useAssistant((s) => s.busy);
  const page = useStore((s) => (s.route.name === "page" ? s.pages[s.route.id] : undefined));
  const [draft, setDraft] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const wide = useWide();
  const boardChat = wide && page?.kind === "board" && !page.deletedAt;

  // A conversation is about one page: each page shows its own recent one, or a fresh start.
  const pageId = page && !page.deletedAt ? page.id : null;
  const shown = useAssistant(() => assistant.chatFor(pageId));
  const turns = shown?.turns ?? [];
  const selection = useAssistant((s) => s.selection);
  const diagram = useTextDiagram(page);
  const sel = selection && selection.pageId === pageId ? selection : null;
  useTrackSelection(open);
  const streaming = turns.some((t) => t.streaming);
  const tail = turns[turns.length - 1];
  const tailKey = tail ? `${tail.id}:${tail.text.length}:${tail.preparing ?? 0}:${tail.status ?? ""}:${tail.waits ? 1 : 0}` : "";

  // "Ask AI" over selected text: focus the box even when the drawer is already open.
  useEffect(() => {
    const focus = () => requestAnimationFrame(() => input.current?.focus());
    window.addEventListener("dovli:assistant-focus", focus);
    return () => window.removeEventListener("dovli:assistant-focus", focus);
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => input.current?.focus());
    else {
      setShowHistory(false);
      count.current = 0; // reopening starts at the newest message
    }
  }, [open]);

  // Keep the newest message in view: jump for a new message, follow along while an answer streams
  // in, but leave the scroll alone when the person has scrolled up to read.
  const count = useRef(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const before = count.current;
    const added = turns.length !== before;
    count.current = turns.length;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    // Opening the panel (or another chat) jumps straight to the end; a new message glides there.
    if (added || near) el.scrollTo({ top: el.scrollHeight, behavior: added && before > 0 && turns.length === before + 1 ? "smooth" : "auto" });
  }, [open, turns.length, tailKey, busy, showHistory]);

  // Grow the box with the text, up to a point.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft, open]);

  if (!open) return null;
  // On a whiteboard (in a window wide enough to sit beside it) the panel is Dovi's: ask anything,
  // and the answer is drawn on the board and told here, part by part.
  if (boardChat && page) return <BoardAssistant page={page} />;

  const send = (text = draft) => {
    if (!text.trim() || busy) return;
    // On a whiteboard in a narrow window: a question is answered on the board, where this panel would cover it.
    if (page?.kind === "board" && pageId) askBoard(pageId, text, (who) => assistant.toggle(who === "assistant"));
    else void assistant.send(text);
    setDraft("");
    setShowHistory(false);
  };
  const pick = (text: string) => {
    if (text.endsWith(" ")) {
      setDraft(text);
      requestAnimationFrame(() => {
        const el = input.current;
        el?.focus();
        el?.setSelectionRange(text.length, text.length);
      });
    } else send(text);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <aside
      aria-label="Assistant"
      data-print="hide"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          assistant.toggle(false);
        }
      }}
      className={cn(
        "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-shell shadow-shell surface-sidebar animate-assistant-in",
        // Narrower windows: the panel floats over the page instead of taking a column.
        "max-[1180px]:fixed max-[1180px]:bottom-[var(--d-shell-gap)] max-[1180px]:right-[var(--d-shell-gap)] max-[1180px]:top-[var(--d-shell-gap)] max-[1180px]:z-40 max-[1180px]:w-[min(380px,calc(100vw-24px))] max-[1180px]:shadow-pop max-[1180px]:[background:linear-gradient(var(--d-sidebar),var(--d-sidebar)),var(--d-bg)]",
        // Phones: the whole screen.
        "max-[860px]:inset-0 max-[860px]:z-50 max-[860px]:w-full max-[860px]:rounded-none max-[860px]:pb-[env(safe-area-inset-bottom)] max-[860px]:pt-[env(safe-area-inset-top)]",
      )}
    >
      <PanelHeader
        title={showHistory ? "History" : "Assistant"}
        context={
          showHistory
            ? undefined
            : page && !page.deletedAt
              ? { mark: page.mark, name: displayTitle(page), kind: page.kind === "board" ? "Whiteboard" : "Page" }
              : { mark: <Icon name="home" size={16} />, name: "All your pages", kind: "Workspace" }
        }
        actions={
          <>
            <IconButton icon="history" label="Conversation history" aria-pressed={showHistory} onClick={() => setShowHistory((h) => !h)} />
            <IconButton
              icon="pencil"
              label="New conversation"
              onClick={() => {
                assistant.newChat();
                setShowHistory(false);
                input.current?.focus();
              }}
            />
            <IconButton icon="close" label="Close assistant" shortcut={`${modKey()}J`} onClick={() => assistant.toggle(false)} />
          </>
        }
      />

      <div ref={scroller} className="assistant-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4" aria-live="polite">
        {showHistory ? (
          <History onClose={() => setShowHistory(false)} />
        ) : turns.length ? (
          <div className="flex flex-col gap-4 px-0.5 pt-4">
            {turns.map((t) => (
              <Message key={t.id} turn={t} />
            ))}
            {busy && !streaming && <Thinking />}
          </div>
        ) : busy ? (
          <div className="pt-4">
            <Thinking />
          </div>
        ) : (
          <Start page={page} onPick={pick} />
        )}
      </div>

      <div className="flex-none px-2.5 pb-2.5">
        <Composer
          inputRef={input}
          value={draft}
          onChange={setDraft}
          onKeyDown={onKey}
          onSubmit={() => send()}
          maxLength={4000}
          busy={busy}
          placeholder={sel ? (sel.kind === "flowchart" ? "Ask about this flowchart, or what to change…" : sel.kind === "text" ? "Ask about the selected text…" : "Ask about the selection…") : page?.kind === "doc" ? "Ask or tell it what to change…" : "Ask anything…"}
        >
          {diagram && !sel && !busy && !turns.some((t) => t.status === "pending") && <DiagramHint key={diagram.id} diagram={diagram} compact />}
          {sel && <SelectionChip selection={sel} onAsk={pick} />}
        </Composer>
      </div>
    </aside>
  );
}
