// "Ask me anything" on a whiteboard, as people see it: Dovi the mascot at the bottom of the board,
// with a speech bubble. Ask it anything and it draws the answer as a flowchart, part by part,
// explaining each part in the bubble (and aloud, when the voice is on) as the board fills in
// (lib/tutor.ts runs the answer; tutorPaint.ts draws it).
//
//   closed    a small "Ask me anything" button
//   ask       type a question (or try the ready-made example, which needs no AI)
//   teaching  the bubble: what Dovi says, the parts as dots, Pause / Continue, Explain again, Ask a follow-up
//   playing   the answer played back from the start, drawn again part by part: Back / Pause / Next

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, Icon, IconButton, cn, modKey } from "@dovli/ui";
import type { Page } from "@dovli/core";
import { aiLabel, refreshUsage, useAIUsage } from "@/lib/ai";
import { settings, useSettings } from "@/lib/settings";
import { tutor, useTutor, type TutorState } from "@/lib/tutor";
import { useSpeaking, voice } from "@/lib/voice";
import { assistant } from "@/lib/assistant";
import { askBoard } from "@/lib/boardActions";
import { ui, useUI } from "@/lib/ui";
import { Mascot, type Mood } from "./Mascot";
import "./tutor.css";

export const IDEAS = ["How does the internet work?", "What happens when I pay by UPI?", "REST vs GraphQL", "How do vaccines work?"];

const SpeakerIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 6.2h2.2L8 3.4v9.200L4.700 9.800H2.500z" fill="currentColor" stroke="none" />
    {on ? (
      <>
        <path d="M10.4 6.1a2.700 2.700 0 0 1 0 3.800" />
        <path d="M12.2 4.3a5.200 5.200 0 0 1 0 7.400" />
      </>
    ) : (
      <path d="M10.6 6.2l3.200 3.600M13.800 6.200l-3.200 3.600" />
    )}
  </svg>
);

/** Voice on or off, right where it's heard. Which voice is chosen in Settings → AI. */
export function VoiceToggle() {
  const on = useSettings((x) => x.tutorVoice);
  if (!voice.available()) return null;
  const label = on ? "Voice on. Press to turn it off" : "Read answers aloud";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={on ? "Voice on (choose a voice in Settings → AI)" : "Read answers aloud"}
      onClick={() => {
        if (on) voice.stop();
        settings.set({ tutorVoice: !on });
      }}
      className={cn("grid size-7 flex-none place-items-center rounded-md transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent", on ? "text-accent" : "text-ink-3")}
    >
      <SpeakerIcon on={on} />
    </button>
  );
}

/** Text that appears a few letters at a time, the way it's said. New text carries on from the old. */
export function useTyped(target: string): string {
  const [shown, setShown] = useState(target.length);
  const last = useRef(target);
  useEffect(() => {
    // A different sentence starts again from its first letter.
    if (!target.startsWith(last.current.slice(0, Math.min(shown, last.current.length)))) setShown(0);
    last.current = target;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(target.length);
      return;
    }
    const timer = window.setInterval(() => {
      setShown((n) => {
        if (n >= target.length) {
          window.clearInterval(timer);
          return n;
        }
        // Faster when there's a lot waiting, so it never falls far behind.
        return Math.min(target.length, n + 1 + Math.floor((target.length - n) / 40));
      });
    }, 18);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return target.slice(0, Math.min(shown, target.length));
}

export function Dots() {
  return (
    <span className="tutor-dots inline-flex items-center gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1.5 rounded-full bg-accent" />
      ))}
    </span>
  );
}

/** The parts of the answer as a row of dots: done, now, still to come. */
function Progress({ total, done, working }: { total: number; done: number; working: boolean }) {
  return (
    <span className="flex items-center gap-1" role="img" aria-label={`${Math.max(0, done)} of ${total} parts done`}>
      {Array.from({ length: total }, (_, i) => {
        const now = working && i === done;
        return <span key={i} className={cn("h-1.5 rounded-full transition-all duration-300", i < done ? "w-3.5 bg-accent" : now ? "tutor-now w-5 bg-accent" : "w-1.5 bg-line-strong")} />;
      })}
    </span>
  );
}

/** Ask from the bubble. Something to do rather than explain is the assistant's, in its own panel. */
const ask = (pageId: string, text: string) => askBoard(pageId, text, (who) => assistant.toggle(who === "assistant"));

function Bubble({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("tutor-bubble tutor-ring tutor-rise relative min-w-0 flex-1 rounded-[20px] p-4 surface-raised max-[520px]:before:hidden", className)}>{children}</div>;
}

/* ---------------------------------------------------------------- asking */

function Ask({ pageId }: { pageId: string }) {
  const ai = useAIUsage();
  const [topic, setTopic] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!ai.loaded) void refreshUsage();
    input.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ready = !ai.loaded || ai.available;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (topic.trim() && ready) ask(pageId, topic);
  };

  return (
    <Bubble>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="display-text m-0 text-lg text-ink">Ask me anything</p>
          <p className="m-0 mt-0.5 text-sm text-ink-3">
            I&apos;ll draw the answer on this board as a flowchart and walk you through it, part by part.{ai.local ? ` Answering with ${aiLabel(ai)}.` : ""}
          </p>
        </div>
        <VoiceToggle />
        <IconButton icon="close" label="Close" size="sm" onClick={() => tutor.close(pageId)} className="-mr-1.5 -mt-1.5" />
      </div>

      {ready ? (
        <>
          <form onSubmit={submit} className="mt-3 flex items-center gap-2 rounded-[14px] bg-well p-1.5 pl-3.5 shadow-sm transition-shadow focus-within:shadow-[0_0_0_2px_var(--d-accent)]">
            <input
              ref={input}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={300}
              placeholder="Any question, like “How does a credit card payment work?”"
              aria-label="Ask me anything"
              className="h-8 min-w-0 flex-1 border-0 bg-transparent text-base text-ink outline-none placeholder:text-ink-4"
            />
            <Button type="submit" variant="accent" size="sm" iconEnd="arrowRight" disabled={!topic.trim()} className="h-8 rounded-[10px] px-3">
              Ask
            </Button>
          </form>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {IDEAS.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => tutor.start(pageId, idea)}
                className="h-7 rounded-full bg-well px-3 text-sm font-medium text-ink-2 shadow-sm transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {idea}
              </button>
            ))}
            <button type="button" onClick={() => tutor.startSample(pageId)} className="ml-auto h-7 rounded-full px-2 text-sm font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
              See an example
            </button>
          </div>
        </>
      ) : (
        <div className="mt-3 flex flex-col gap-2.5">
          <p className="m-0 rounded-[12px] bg-accent-soft px-3 py-2 text-sm text-ink-2">
            {ai.reason === "sign-in" ? "Sign in to ask anything with Dovli AI." : "To ask anything, connect an AI first. It takes a minute."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="accent" size="sm" icon="play" onClick={() => tutor.startSample(pageId)}>
              See an example
            </Button>
            <Button variant="secondary" size="sm" onClick={() => (ai.reason === "sign-in" ? ui.set({ signIn: true }) : ui.set({ settings: "ai" }))}>
              {ai.reason === "sign-in" ? "Sign in" : "Connect an AI"}
            </Button>
          </div>
        </div>
      )}
    </Bubble>
  );
}

/* ---------------------------------------------------------------- an answer */

function Lesson({ pageId, state }: { pageId: string; state: TutorState }) {
  const ai = useAIUsage();
  const { lesson, busy, error, asking, auto } = state;
  const say = useTyped(state.say);
  const [question, setQuestion] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (asking) box.current?.focus();
  }, [asking]);

  const total = lesson?.plan.steps.length ?? 0;
  const done = lesson ? lesson.index + 1 : 0;
  const finished = !!lesson?.done && !busy;
  const waiting = (busy === "plan" || busy === "think") && !state.say;
  const more = !!lesson && lesson.index >= 0 && lesson.index < total - 1;
  // Explaining again and answering a follow-up need the AI, even in the ready-made example.
  const canAsk = ai.available;
  const needAI = "Connect an AI in Settings to use this";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    ask(pageId, question);
    setQuestion("");
  };

  return (
    <Bubble>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-accent">{finished ? `All drawn · ${lesson!.plan.title}` : state.label}</span>
        {total > 1 && <Progress total={total} done={done} working={!!busy && (state.label.startsWith("Step") || state.label.startsWith("Answer"))} />}
        <span className="-my-1 -mr-1.5 flex items-center">
          <VoiceToggle />
          <IconButton icon="minus" label="Tuck away" size="sm" onClick={() => tutor.setSmall(pageId, true)} />
          <IconButton icon="close" label="Close" size="sm" onClick={() => tutor.close(pageId)} />
        </span>
      </div>

      <div className="mt-1.5 min-h-[3.2rem] text-md leading-relaxed text-ink" aria-live="polite">
        {error ? (
          <p className="m-0 text-danger">{error}</p>
        ) : waiting ? (
          <p className="m-0 flex items-center gap-2 text-ink-3">
            <Dots />
            {busy === "plan" ? (ai.local ? "Asking the AI on this computer. This can take a little while…" : "Working out how to draw this…") : "Thinking…"}
          </p>
        ) : (
          <p className="m-0">
            {say}
            {busy === "draw" && say.length >= state.say.length && (
              <span className="ml-2 inline-flex items-center gap-1.5 align-middle text-sm text-ink-3">
                <Icon name="pencil" size={13} /> drawing
              </span>
            )}
          </p>
        )}
      </div>

      {asking ? (
        <form onSubmit={submit} className="mt-2.5 flex items-center gap-2 rounded-[14px] bg-well p-1.5 pl-3.5 shadow-sm transition-shadow focus-within:shadow-[0_0_0_2px_var(--d-accent)]">
          <input
            ref={box}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && tutor.setAsking(pageId, false)}
            maxLength={500}
            placeholder="Ask a follow-up about this"
            aria-label="Your question"
            className="h-8 min-w-0 flex-1 border-0 bg-transparent text-base text-ink outline-none placeholder:text-ink-4"
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => tutor.setAsking(pageId, false)}>
            Cancel
          </Button>
          <Button type="submit" variant="accent" size="sm" disabled={!question.trim()} className="rounded-[10px]">
            Ask
          </Button>
        </form>
      ) : (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {error ? (
            <>
              <Button variant="accent" size="sm" icon="sync" onClick={() => tutor.retry(pageId)}>
                Try again
              </Button>
              <Button variant="ghost" size="sm" onClick={() => tutor.restart(pageId)}>
                Ask something else
              </Button>
            </>
          ) : (
            <>
              {lesson && lesson.index >= 0 && (
                <>
                  <Button variant="ghost" size="sm" icon="sync" disabled={!!busy || !canAsk} title={canAsk ? undefined : needAI} onClick={() => tutor.again(pageId)}>
                    Explain again
                  </Button>
                  <Button variant="ghost" size="sm" icon="help" disabled={!!busy || !canAsk} title={canAsk ? undefined : needAI} onClick={() => tutor.setAsking(pageId, true)}>
                    Ask a follow-up
                  </Button>
                </>
              )}
              <span className="flex-1" />
              {finished ? (
                <>
                  <Button variant="secondary" size="sm" icon="sparkles" onClick={() => tutor.restart(pageId)}>
                    New question
                  </Button>
                  {!!lesson?.path.length && (
                    <Button variant="accent" size="sm" onClick={() => tutor.play(pageId)} className="rounded-[10px] px-3.5">
                      <PlayIcon />
                      Play it
                    </Button>
                  )}
                </>
              ) : auto && (busy || more) ? (
                // It carries on by itself, like a presentation. Pause holds it on this part.
                <Button variant="secondary" size="sm" onClick={() => tutor.pause(pageId)} className="min-w-[92px] rounded-[10px]">
                  <PauseIcon />
                  Pause
                </Button>
              ) : (
                <Button variant="accent" size="sm" iconEnd="arrowRight" disabled={!!busy || !more} onClick={() => tutor.next(pageId)} className="rounded-[10px] px-3.5">
                  {busy ? (busy === "draw" ? "Drawing" : "Thinking") : "Continue"}
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </Bubble>
  );
}

/* ---------------------------------------------------------------- playing an answer back */

export const PauseIcon = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
    <rect x="3.5" y="3" width="3.2" height="10" rx="1" />
    <rect x="9.3" y="3" width="3.2" height="10" rx="1" />
  </svg>
);
export const PlayIcon = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
    <path d="M4.5 3.2v9.6a.6.6 0 0 0 .9.5l8-4.800a.6.6 0 0 0 0-1L5.4 2.700a.6.6 0 0 0-.9.5z" />
  </svg>
);

function Player({ pageId, state }: { pageId: string; state: TutorState }) {
  const { lesson, playing } = state;
  const say = useTyped(state.say);
  const total = lesson?.path.length ?? 0;
  const at = playing?.at ?? 0;
  const atEnd = at >= total - 1;

  // ← → move a part, Space pauses, Esc leaves: the board itself is only being watched.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") tutor.playStep(pageId, 1);
      else if (e.key === "ArrowLeft") tutor.playStep(pageId, -1);
      else if (e.key === " ") tutor.playPause(pageId);
      else if (e.key === "Escape") tutor.playStop(pageId);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pageId]);

  return (
    <Bubble>
      <div className="flex items-center gap-2">
        <span className="flex h-5 flex-none items-center gap-1 rounded-full bg-accent-soft px-2 text-2xs font-semibold text-accent">Playing</span>
        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-accent">{state.label}</span>
        <span className="flex-none text-xs tabular-nums text-ink-3">
          {at + 1} / {total}
        </span>
        <span className="-my-1 -mr-1.5 flex items-center">
          <VoiceToggle />
          <IconButton icon="close" label="Stop playing (Esc)" size="sm" onClick={() => tutor.playStop(pageId)} />
        </span>
      </div>

      {/* Where in the answer this is: a bar per part. Press one to jump there. */}
      <div className="mt-2 flex items-center gap-1" role="group" aria-label="Parts of the answer">
        {Array.from({ length: total }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Go to part ${i + 1}`}
            aria-current={i === at ? "step" : undefined}
            onClick={() => tutor.play(pageId, i, false)}
            className="group flex h-3 min-w-0 flex-1 items-center focus-visible:outline-none"
          >
            <span className={cn("h-1 w-full rounded-full transition-colors group-hover:bg-accent group-focus-visible:ring-2 group-focus-visible:ring-accent", i <= at ? "bg-accent" : "bg-line-strong")} />
          </button>
        ))}
      </div>

      <p className="m-0 mt-2 min-h-[3.2rem] text-md leading-relaxed text-ink" aria-live="polite">
        {say}
      </p>

      <div className="mt-2.5 flex items-center gap-1.5">
        <Button variant="ghost" size="sm" icon="chevronLeft" disabled={at === 0} onClick={() => tutor.playStep(pageId, -1)}>
          Back
        </Button>
        <Button variant="secondary" size="sm" onClick={() => tutor.playPause(pageId)} className="min-w-[92px]">
          {playing?.auto ? <PauseIcon /> : <PlayIcon />}
          {playing?.auto ? "Pause" : atEnd ? "Play again" : "Play"}
        </Button>
        <span className="flex-1" />
        {atEnd ? (
          <Button variant="accent" size="sm" icon="check" onClick={() => tutor.playStop(pageId)} className="rounded-[10px] px-3.5">
            Done
          </Button>
        ) : (
          <Button variant="accent" size="sm" iconEnd="arrowRight" onClick={() => tutor.playStep(pageId, 1)} className="rounded-[10px] px-3.5">
            Next
          </Button>
        )}
      </div>
    </Bubble>
  );
}

/* ---------------------------------------------------------------- the dock */

export function moodOf(state: TutorState, typing: boolean, speaking: boolean): Mood {
  if (state.error) return "idle";
  if (speaking) return "talk";
  if (state.playing) return state.busy === "draw" ? "draw" : state.playing.auto ? "talk" : "idle";
  if (state.busy === "plan" || (state.busy === "think" && !state.say)) return "think";
  if (state.busy === "think" || typing) return "talk";
  if (state.busy === "draw") return "draw";
  if (state.lesson?.done) return "cheer";
  return "idle";
}

/**
 * True when the board is narrow enough that the whiteboard moves its own tools to the bottom
 * (it does so by the board's width, not the window's): the tutor then sits above them.
 */
function useNarrow(): [(el: HTMLDivElement | null) => void, boolean] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 730));
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);
  return [setEl, narrow];
}

/** Whether the window has room for the chat beside the board (the assistant takes a column from 1181px). */
export function useWide(): boolean {
  const [wide, setWide] = useState(() => typeof matchMedia === "function" && matchMedia("(min-width: 1181px)").matches);
  useEffect(() => {
    const q = matchMedia("(min-width: 1181px)");
    const on = () => setWide(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return wide;
}

const dock = (narrow: boolean) => cn("pointer-events-none absolute inset-x-0 z-30 flex justify-center px-4", narrow ? "bottom-[76px] px-2.5" : "bottom-4");

export function TutorDock({ page }: { page: Page }) {
  const state = useTutor(page.id);
  const [ref, narrow] = useNarrow();
  const speaking = useSpeaking();
  // The mascot talks while its words are still arriving (or being said aloud).
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!state.say || state.busy !== "draw") return setTyping(false);
    setTyping(true);
    const t = window.setTimeout(() => setTyping(false), Math.min(6000, state.say.length * 22));
    return () => window.clearTimeout(t);
  }, [state.say, state.busy]);

  const wide = useWide();
  const chatOpen = useUI((s) => s.assistant);
  if (page.deletedAt) return null;

  // Wide windows: the answer is a conversation in the panel beside the board (BoardAssistant),
  // as the assistant is beside a note. Here there's only Dovi, to open it.
  if (wide) {
    if (chatOpen) return null;
    const lesson = state.lesson;
    const going = !!lesson && state.phase === "teaching";
    const label = going ? (state.playing ? "Playing" : lesson.done ? "Answer ready" : state.busy || state.auto ? `Part ${Math.max(1, lesson.index + 1)} of ${lesson.plan.steps.length}` : "Continue the answer") : "Ask me anything";
    return (
      <div ref={ref} data-print="hide" className={dock(narrow)}>
        <button
          type="button"
          onClick={() => assistant.toggle(true)}
          title={`Ask anything. The answer is drawn on this board, part by part (${modKey()}J)`}
          className="tutor-ring tutor-rise group pointer-events-auto flex h-11 items-center gap-2 rounded-full py-0 pl-1.5 pr-4 text-base font-semibold text-ink surface-raised transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Mascot size={34} mood={moodOf(state, typing, speaking)} className="-mt-1" />
          <span>{label}</span>
          {state.busy ? <Dots /> : <Icon name="sparkles" size={14} className="text-accent" />}
        </button>
      </div>
    );
  }

  const saved = state.phase === "closed" ? tutor.saved(page.id) : null;
  const resume = saved && saved.index >= 0 && !saved.done;

  // Out of the way: just Dovi and a button.
  if (state.phase === "closed" || state.small) {
    const lesson = state.lesson;
    const label = state.small && lesson ? (lesson.done ? "All drawn" : `Part ${Math.max(1, lesson.index + 1)} of ${lesson.plan.steps.length}`) : resume ? "Continue the answer" : saved?.done && saved.path.length ? "Play the answer" : "Ask me anything";
    return (
      <div ref={ref} data-print="hide" className={dock(narrow)}>
        <button
          type="button"
          onClick={() => {
            if (state.small) return tutor.setSmall(page.id, false);
            tutor.open(page.id);
            // A finished answer goes straight to playing: that's what the button says.
            if (saved?.done && saved.path.length) tutor.play(page.id);
          }}
          title={state.small ? "Back to the answer" : "Ask anything. The answer is drawn on this board, part by part"}
          className="tutor-ring group pointer-events-auto flex h-11 items-center gap-2 rounded-full py-0 pl-1.5 pr-4 text-base font-semibold text-ink surface-raised transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Mascot size={34} mood={moodOf(state, typing, speaking)} className="-mt-1" />
          <span>{label}</span>
          {state.busy ? <Dots /> : <Icon name="sparkles" size={14} className="text-accent" />}
        </button>
      </div>
    );
  }

  return (
    <div ref={ref} data-print="hide" className={dock(narrow)}>
      <div className="pointer-events-auto flex w-full max-w-[640px] items-end gap-2.5">
        <Mascot size={narrow ? 56 : 78} mood={state.phase === "ask" ? "idle" : moodOf(state, typing, speaking)} className="-mb-1 max-[520px]:hidden" />
        {state.phase === "ask" ? <Ask pageId={page.id} /> : state.playing ? <Player pageId={page.id} state={state} /> : <Lesson pageId={page.id} state={state} />}
      </div>
    </div>
  );
}
