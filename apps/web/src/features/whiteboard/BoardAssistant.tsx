// The assistant beside a whiteboard. It is the same panel as beside a note (AssistantPanel.tsx:
// same header, messages, box and footer), doing what a board needs: ask anything and the answer
// is drawn on the board, part by part, and told here; each message can show its part of the board;
// Play runs the answer again like a presentation. It also moves things between the board and
// notes when asked: save the answer as a note, or put the board into a note (lib/boardActions.ts).
//
// (lib/tutor.ts runs the answer; tutorPaint.ts draws it. In narrow windows, where a panel would
// cover the board, TutorDock's small bubble is used instead.)

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button, Icon, IconButton, cn, modKey, type IconName } from "@dovli/ui";
import { displayTitle, type Page } from "@dovli/core";
import { refreshUsage, useAIUsage } from "@/lib/ai";
import { assistant } from "@/lib/assistant";
import { attachBoard, boardIntent, boardToNote, shownTopic, takePending } from "@/lib/boardActions";
import { store } from "@/lib/store";
import { LOCAL_AI } from "@/lib/localAITypes";
import { tutor, useTutor, type TutorState } from "@/lib/tutor";
import { ui } from "@/lib/ui";
import { useSpeaking } from "@/lib/voice";
import { ModelChip } from "@/features/assistant/ModelChip";
import { Dots, IDEAS, PauseIcon, PlayIcon, VoiceToggle, useTyped } from "./TutorDock";
import "./tutor.css";

/** Sound bars, moving while the words are said aloud. */
const Bars = () => (
  <span className="bchat-eq inline-flex h-3 items-end gap-[2px]" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => (
      <span key={i} className="w-[2px] rounded-full bg-accent" />
    ))}
  </span>
);

/* The same shapes as the messages beside a note. */

function Mine({ children }: { children: ReactNode }) {
  return (
    <div className="bchat-in flex justify-end">
      <div className="max-w-[86%] whitespace-pre-wrap break-words rounded-[16px] rounded-br-[6px] bg-accent-soft px-3.5 py-2 text-base text-ink">{children}</div>
    </div>
  );
}

function Theirs({ children, error, now, mark = "sparkles" }: { children: ReactNode; error?: boolean; now?: boolean; mark?: IconName }) {
  return (
    <div data-now={now || undefined} className={cn("bchat-in flex gap-2.5 transition-opacity duration-300", now && "bchat-now relative -mx-2 rounded-[14px] bg-panel p-2 shadow-sm")}>
      <span aria-hidden="true" className={cn("mt-0.5 grid size-6 flex-none place-items-center rounded-full", error ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent")}>
        <Icon name={error ? "alert" : mark} size={13} />
      </span>
      <div className={cn("min-w-0 flex-1 break-words text-base leading-relaxed", error ? "text-danger" : "text-ink-2")}>{children}</div>
    </div>
  );
}

const chip =
  "inline-flex h-6 items-center gap-1 rounded-full bg-panel px-2 text-xs font-medium text-ink-2 shadow-sm transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50";

/** One part of the answer: what is said about what was drawn. */
function Part({ label, text, state, onShow, live }: { label: string; text: string; state: "now" | "said" | "later"; onShow?: () => void; live?: boolean }) {
  const speaking = useSpeaking();
  return (
    <div className={cn("transition-opacity duration-300", state === "later" && "opacity-40")}>
      <Theirs now={state === "now"}>
        <span className="mb-0.5 flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">{label}</span>
          {state === "now" && speaking && <Bars />}
        </span>
        <p className={cn("m-0", live && "bchat-caret")}>{text}</p>
        {onShow && (
          <button type="button" onClick={onShow} className={cn(chip, "mt-2")}>
            <Icon name="board" size={11} className="text-accent" />
            Show on the board
          </button>
        )}
      </Theirs>
    </div>
  );
}

/** The plan for a longer answer, as a card: each step ticks off as it's drawn. */
function Plan({ state }: { state: TutorState }) {
  const lesson = state.lesson!;
  const steps = lesson.plan.steps;
  const done = lesson.done ? steps.length : Math.max(0, lesson.index + (state.busy && state.label.startsWith("Step") ? 0 : 1));
  const working = !!state.busy && !lesson.done;
  return (
    <Theirs>
      <p className="m-0">I&apos;ll draw this on the board in {steps.length} parts.</p>
      <div className="mt-3 overflow-hidden rounded-[14px] bg-panel shadow-sm">
        <div className="flex items-center gap-2.5 px-3.5 py-3">
          <span className="grid size-7 flex-none place-items-center rounded-[9px] bg-accent-soft text-accent">
            <Icon name="outline" size={14} />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{lesson.plan.title}</span>
          <span className="flex-none text-xs tabular-nums text-ink-3">
            {Math.min(done, steps.length)} of {steps.length}
          </span>
        </div>
        <ol className="m-0 flex list-none flex-col px-3.5 pb-3.5 pt-0">
          {steps.map((s, i) => {
            const is = i < done ? "done" : i === done && working ? "now" : "todo";
            return (
              <li key={i} className="relative flex items-start gap-2.5 pb-2 last:pb-0">
                {i < steps.length - 1 && (
                  <span aria-hidden="true" className="absolute bottom-0 left-[8.5px] top-[18px] w-px overflow-hidden rounded-full bg-line">
                    <span className={cn("block w-full bg-accent transition-[height] duration-700 ease-out", i < done ? "h-full" : "h-0")} />
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-px grid size-[18px] flex-none place-items-center rounded-full text-[10px] font-bold transition-colors duration-300",
                    is === "done" ? "bchat-pop bg-accent text-accent-ink" : is === "now" ? "tutor-now bg-accent-soft text-accent" : "bg-well text-ink-3",
                  )}
                >
                  {is === "done" ? <Icon name="check" size={11} /> : i + 1}
                </span>
                <span className={cn("min-w-0 flex-1 text-sm leading-snug transition-colors", is === "todo" ? "text-ink-3" : "font-medium text-ink")}>{s.title}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </Theirs>
  );
}

function Working({ label, local }: { label: string; local: boolean }) {
  const ai = useAIUsage();
  const who = ai.local ? LOCAL_AI[ai.local.app].name : null;
  return (
    <Theirs>
      <span className="flex items-center gap-2 text-ink" role="status">
        <Dots />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
      </span>
      <span className="mt-2.5 flex flex-col gap-2" aria-hidden="true">
        {[92, 78, 54].map((w) => (
          <span key={w} className="bchat-shimmer h-2.5 rounded-full" style={{ width: `${w}%` }} />
        ))}
      </span>
      {local && <span className="mt-2 block text-xs text-ink-3">{who ?? "The AI on this computer"} is answering on this computer. That can take a little while.</span>}
    </Theirs>
  );
}

/** Something the assistant did with notes, with a way to go and see it. */
interface Did {
  id: number;
  /** It shows after this many parts of the answer. */
  at: number;
  ask?: string;
  text: string;
  noteId?: string;
}

function DidCard({ did }: { did: Did }) {
  const note = did.noteId ? store.get().pages[did.noteId] : null;
  return (
    <>
      {did.ask && <Mine>{did.ask}</Mine>}
      <Theirs>
        <p className="m-0">{did.text}</p>
        {note && !note.deletedAt && (
          <button
            type="button"
            onClick={() => store.navigate({ name: "page", id: note.id })}
            className="mt-3 flex w-full items-center gap-2.5 overflow-hidden rounded-[14px] bg-panel px-3.5 py-3 text-left shadow-sm transition-[box-shadow,transform] hover:-translate-y-px hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="grid size-7 flex-none place-items-center rounded-[9px] bg-accent-soft font-serif text-accent">{note.mark}</span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-semibold text-ink">{displayTitle(note)}</span>
              <span className="text-xs text-ink-3">Note · open it</span>
            </span>
            <Icon name="arrowRight" size={13} className="flex-none text-ink-4" />
          </button>
        )}
      </Theirs>
    </>
  );
}

type Suggestion = { icon: IconName; text: string; run: () => void };

/** Nothing asked yet: the same starting screen as beside a note. */
function Start({ list, error }: { list: Suggestion[]; error: string | null }) {
  const ai = useAIUsage();
  const ready = !ai.loaded || ai.available;
  return (
    <div className="flex flex-col gap-5 px-1 pt-6">
      <div className="flex flex-col items-start gap-3">
        <span className="bchat-in grid size-10 place-items-center rounded-[14px] bg-accent-soft text-accent">
          <Icon name="sparkles" size={20} />
        </span>
        <div className="bchat-in" style={{ animationDelay: "50ms" }}>
          <h2 className="m-0 text-xl font-semibold tracking-tight text-ink">What should I draw on this board?</h2>
          <p className="m-0 mt-1 text-base text-ink-3">Ask anything. I&apos;ll draw the answer as a flowchart and walk you through it, and I can turn it into notes.</p>
        </div>
      </div>
      {!ready && (
        <div className="bchat-in flex flex-col items-start gap-2.5 rounded-[14px] bg-panel p-3.5 shadow-sm">
          <p className="m-0 text-sm text-ink-2">{ai.reason === "sign-in" ? "Sign in to ask anything with Dovli AI." : "To ask anything, connect an AI first. It takes a minute."}</p>
          <Button variant="accent" size="sm" onClick={() => (ai.reason === "sign-in" ? ui.set({ signIn: true }) : ui.set({ settings: "ai" }))}>
            {ai.reason === "sign-in" ? "Sign in" : "Connect an AI"}
          </Button>
        </div>
      )}
      {error && (
        <p className="bchat-in m-0 rounded-[14px] bg-danger-soft p-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {list.map((s, i) => (
          <li key={s.text} className="bchat-in" style={{ animationDelay: `${110 + i * 45}ms` }}>
            <button
              type="button"
              onClick={s.run}
              className="flex w-full items-center gap-2.5 rounded-md bg-panel px-3 py-2.5 text-left text-base text-ink shadow-sm transition-[box-shadow,transform] hover:-translate-y-px hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Icon name={s.icon} size={15} className="flex-none text-accent" />
              <span className="flex-1">{s.text}</span>
              <Icon name="arrowRight" size={13} className="text-ink-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

let didId = 0;

export function BoardAssistant({ page }: { page: Page }) {
  const pageId = page.id;
  const state = useTutor(pageId);
  const ai = useAIUsage();
  const speaking = useSpeaking();
  const [draft, setDraft] = useState("");
  const [did, setDid] = useState<Did[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const { lesson, busy, error, playing, auto } = state;
  const said = useTyped(state.say);

  // Opening the panel opens the conversation: the last answer on this board, or a fresh start.
  useEffect(() => {
    const now = tutor.get(pageId);
    if (now.phase === "closed") tutor.open(pageId);
    if (now.small) tutor.setSmall(pageId, false);
    if (!ai.loaded) void refreshUsage();
    requestAnimationFrame(() => input.current?.focus());
    setDid([]);
    // A question handed over from a note ("draw this page"): asked once the board can be drawn on.
    let tries = 0;
    const timer = window.setInterval(() => {
      if (!tutor.ready(pageId) && ++tries < 100) return;
      window.clearInterval(timer);
      // Taken only now, so a panel that opens twice in a row still asks it exactly once.
      const topic = takePending(pageId);
      if (topic) tutor.start(pageId, topic);
    }, 100);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId]);

  const path = lesson?.path ?? [];
  const total = lesson?.plan.steps.length ?? 0;
  const started = !!lesson && lesson.index >= 0;
  const finished = !!lesson?.done && !busy && !playing;
  const more = started && lesson!.index < total - 1;
  // The words arriving for the part being drawn now; it joins the list once it's on the board.
  const live = !playing && !!busy && !!state.say && busy !== "plan";
  const canAsk = ai.available;
  const hasDrawing = !!page.board?.elements?.some((e: any) => !e.isDeleted);

  // Follow the conversation: the newest message, or the part being played.
  const key = `${path.length}:${did.length}:${busy ?? ""}:${live ? said.length >> 5 : 0}:${playing?.at ?? ""}:${error ?? ""}:${lesson?.id ?? ""}`;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (playing) return void el.querySelector("[data-now]")?.scrollIntoView({ block: "center", behavior: "smooth" });
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [key, playing]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  // Playing is driven from the keyboard too, as a presentation is.
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, [contenteditable=true]")) return;
      if (e.key === "ArrowRight") tutor.playStep(pageId, 1);
      else if (e.key === "ArrowLeft") tutor.playStep(pageId, -1);
      else if (e.key === " ") tutor.playPause(pageId);
      else if (e.key === "Escape") tutor.playStop(pageId);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [playing, pageId]);

  const add = (d: Omit<Did, "id" | "at">) => setDid((all) => [...all, { ...d, id: ++didId, at: tutor.get(pageId).lesson?.path.length ?? 0 }]);
  const saveNote = (ask?: string) => {
    const note = boardToNote(page, tutor.get(pageId).lesson);
    add({ ask, noteId: note.id, text: path.length ? `I wrote this answer up as a note, with ${path.length} ${path.length === 1 ? "part" : "parts"} and the whiteboard at the end.` : "I made a note with this whiteboard in it." });
  };
  const attach = async (ask?: string) => {
    const out = await attachBoard(page);
    if (!out) return add({ ask, text: "No note was picked, so nothing changed." });
    add({ ask, noteId: out.note.id, text: out.already ? "This whiteboard is already in that note." : "I added this whiteboard to the end of that note. You can zoom and look around it there." });
  };

  const send = (text = draft) => {
    const clean = text.trim();
    if (!clean || busy || playing) return;
    setDraft("");
    // Moving things between the board and notes needs no AI; everything else is something to draw.
    const intent = boardIntent(clean);
    if (intent === "note") return saveNote(clean);
    if (intent === "attach") return void attach(clean);
    if (lesson && started) tutor.doubt(pageId, clean);
    else tutor.start(pageId, clean);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };
  const followUp = !!lesson && started;
  const fresh = () => {
    tutor.restart(pageId);
    setDid([]);
    requestAnimationFrame(() => input.current?.focus());
  };

  const starts: Suggestion[] = [
    ...IDEAS.slice(0, 3).map((idea) => ({ icon: "sparkles" as const, text: idea, run: () => send(idea) })),
    ...(hasDrawing ? [{ icon: "page" as const, text: "Make a note with this whiteboard in it", run: () => saveNote() }] : []),
    { icon: "link", text: "Add this whiteboard to a note…", run: () => void attach() },
    { icon: "play", text: "See an example (no AI needed)", run: () => tutor.startSample(pageId) },
  ];
  const before = (n: number) => did.filter((d) => d.at === n);

  return (
    <aside
      aria-label="Assistant"
      data-print="hide"
      data-board-chat=""
      onKeyDown={(e) => {
        if (e.key === "Escape" && !playing) {
          e.stopPropagation();
          assistant.toggle(false);
        }
      }}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-shell shadow-shell surface-sidebar animate-assistant-in"
    >
      <header className="flex h-14 flex-none items-center gap-1 pl-4 pr-2">
        <Icon name="sparkles" size={16} className={cn("text-accent", (busy || playing) && "bchat-spark")} />
        <h2 className="m-0 flex-1 text-md font-semibold text-ink">Assistant</h2>
        <VoiceToggle />
        <IconButton icon="pencil" label="New conversation" disabled={!!playing || (!lesson && !did.length)} onClick={fresh} />
        <IconButton icon="close" label="Close assistant" shortcut={`${modKey()}J`} onClick={() => assistant.toggle(false)} />
      </header>

      <div ref={scroller} className="assistant-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4" aria-live="polite">
        {!lesson ? (
          busy ? (
            <div className="pt-4">
              <Working label="Working out the answer" local={!!ai.local} />
            </div>
          ) : did.length ? (
            <div className="flex flex-col gap-5 pt-2">
              {did.map((d) => (
                <DidCard key={d.id} did={d} />
              ))}
            </div>
          ) : (
            <Start list={starts} error={error} />
          )
        ) : (
          <div className="flex flex-col gap-5 pt-2">
            <Mine>{shownTopic(lesson.topic)}</Mine>
            {total > 1 && <Plan state={state} />}
            {before(0).map((d) => (
              <DidCard key={d.id} did={d} />
            ))}
            {path.map((p, i) => (
              <div key={`${lesson.id}:${i}`} className="flex flex-col gap-5">
                {p.ask && <Mine>{p.ask}</Mine>}
                <Part
                  label={p.label}
                  text={p.say}
                  state={playing ? (i === playing.at ? "now" : i < playing.at ? "said" : "later") : i === path.length - 1 && !busy && speaking ? "now" : "said"}
                  onShow={playing || busy ? undefined : () => tutor.focus(pageId, i)}
                />
                {before(i + 1).map((d) => (
                  <DidCard key={d.id} did={d} />
                ))}
              </div>
            ))}
            {!playing && busy && (live ? <Part label={state.label} text={said} state="now" live={said.length < state.say.length} /> : <Working label={state.label || "Thinking"} local={!!ai.local} />)}
            {error && (
              <Theirs error>
                <p className="m-0">{error}</p>
                <span className="mt-2.5 flex gap-2">
                  <Button variant="accent" size="sm" icon="sync" onClick={() => tutor.retry(pageId)}>
                    Try again
                  </Button>
                  <Button variant="secondary" size="sm" onClick={fresh}>
                    New conversation
                  </Button>
                </span>
              </Theirs>
            )}
            {finished && !error && (
              <div className="bchat-in flex flex-col gap-2 pl-[34px]">
                <span className="flex items-center gap-1.5 text-xs text-ink-3">
                  <Icon name="check" size={12} className="bchat-pop text-ok" />
                  It&apos;s all on the board.
                </span>
                <span className="flex flex-wrap gap-1.5">
                  <button type="button" className={chip} onClick={() => saveNote()}>
                    <Icon name="page" size={11} className="text-accent" />
                    Save as a note
                  </button>
                  <button type="button" className={chip} onClick={() => void attach()}>
                    <Icon name="link" size={11} className="text-accent" />
                    Add to a note…
                  </button>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex-none px-3 pb-3">
        <div className="mb-1.5 flex items-center gap-1.5 px-1 text-xs text-ink-3">
          <span className="font-serif text-ink-4">{page.mark}</span>
          <span className="truncate">{playing ? `Playing part ${playing.at + 1} of ${path.length}` : `Working on “${displayTitle(page)}”`}</span>
        </div>
        {playing ? (
          <div className="bchat-in rounded-md bg-panel p-2.5 shadow-sm">
            <div className="mb-2 flex gap-1" role="group" aria-label="Parts of the answer">
              {path.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Part ${i + 1}: ${p.label}`}
                  aria-current={i === playing.at ? "step" : undefined}
                  onClick={() => tutor.play(pageId, i, playing.auto)}
                  className="group/bar h-4 flex-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className={cn("block h-1.5 rounded-full transition-colors duration-300 group-hover/bar:bg-accent", i < playing.at ? "bg-accent" : i === playing.at ? "tutor-now bg-accent" : "bg-line-strong")} />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="secondary" size="sm" icon="chevronLeft" disabled={playing.at === 0} onClick={() => tutor.playStep(pageId, -1)}>
                Back
              </Button>
              <Button variant="secondary" size="sm" onClick={() => tutor.playPause(pageId)} className="min-w-[84px]">
                {playing.auto ? <PauseIcon /> : <PlayIcon />}
                {playing.auto ? "Pause" : "Play"}
              </Button>
              <Button variant="secondary" size="sm" iconEnd="arrowRight" disabled={playing.at >= path.length - 1} onClick={() => tutor.playStep(pageId, 1)}>
                Next
              </Button>
              <span className="flex-1" />
              <Button variant="accent" size="sm" onClick={() => tutor.playStop(pageId)}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="assistant-box rounded-md bg-panel shadow-sm transition-shadow"
          >
            <label htmlFor="assistant-input" className="sr-only">
              Message the assistant
            </label>
            <textarea
              id="assistant-input"
              ref={input}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKey}
              maxLength={followUp ? 500 : 300}
              placeholder={followUp ? (canAsk ? "Ask a follow-up, or say “save this as a note”…" : "Connect an AI to ask follow-ups…") : "Ask anything, and I'll draw it…"}
              className="block max-h-[180px] w-full resize-none border-0 bg-transparent px-3 pb-1 pt-2.5 text-base text-ink outline-none placeholder:text-ink-4"
            />
            <div className="flex min-h-10 items-center gap-1.5 px-2 pb-2">
              {lesson && !error && (
                <>
                  {finished ? (
                    !!path.length && (
                      <button type="button" className={cn(chip, "h-7 bg-accent-soft px-2.5 text-accent shadow-none hover:text-accent")} onClick={() => tutor.play(pageId)}>
                        <PlayIcon />
                        Play it
                      </button>
                    )
                  ) : auto && (busy || more) ? (
                    <button type="button" className={cn(chip, "h-7 bg-well px-2.5 shadow-none")} onClick={() => tutor.pause(pageId)}>
                      <PauseIcon />
                      Pause
                    </button>
                  ) : (
                    <button type="button" className={cn(chip, "h-7 bg-accent-soft px-2.5 text-accent shadow-none hover:text-accent")} disabled={!!busy || !more} onClick={() => tutor.next(pageId)}>
                      {busy ? (busy === "draw" ? "Drawing…" : "Thinking…") : "Continue"}
                      {!busy && <Icon name="arrowRight" size={11} />}
                    </button>
                  )}
                  {started && (
                    <button type="button" className={cn(chip, "h-7 bg-well px-2.5 shadow-none")} disabled={!!busy || !canAsk} onClick={() => tutor.again(pageId)}>
                      <Icon name="sync" size={11} />
                      Explain again
                    </button>
                  )}
                </>
              )}
              <span className="flex-1" />
              <button
                type="submit"
                disabled={!draft.trim() || !!busy}
                aria-label="Send"
                className="assistant-send grid size-8 place-items-center rounded-full bg-accent text-accent-ink hover:brightness-110 disabled:opacity-40"
              >
                <Icon name="arrowUp" size={16} />
              </button>
            </div>
          </form>
        )}
        <p className="m-0 mt-1.5 flex items-center gap-1 px-1 text-xs text-ink-4">
          <span className="truncate">Answers are drawn on the board. Undo any time.</span>
          <ModelChip />
        </p>
      </div>
    </aside>
  );
}
