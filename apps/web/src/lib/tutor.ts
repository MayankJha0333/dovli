// The whiteboard tutor's state: the lesson on each board, asking the AI for the next step, and
// handing what comes back to the board to draw. The checking is pure and tested (tutorCore.ts), and
// so is the placing (tutorLayout.ts); this file does the I/O.
//
// A lesson belongs to one whiteboard page. It is remembered on this device, so leaving a board and
// coming back picks the lesson up at the same step. What was drawn is ordinary whiteboard content,
// saved with the page like anything else.

import { useSyncExternalStore } from "react";
import { aiFetch, allowanceLeft, countUsage } from "./ai";
import { describeDraw, parsePlan, parseStep, type LessonPlan, type LessonStep } from "./tutorCore";
import { voice } from "./voice";
import type { Section } from "./tutorLayout";
import { SAMPLE_PLAN, SAMPLE_STEPS, SAMPLE_TOPIC } from "./tutorSample";

export interface Lesson {
  id: string;
  topic: string;
  plan: LessonPlan;
  /** The step last taught (from 0), or -1 before the first. */
  index: number;
  /** What each taught step said and drew, for the AI to build on. */
  history: { title: string; say: string; drew: string }[];
  /**
   * Everything taught so far, in order, each with the words that went with it: the lesson's "path".
   * Play walks it again from the start. Entry n is what the board has under part n.
   */
  path: { label: string; say: string; ask?: string }[];
  /** The left edge the lesson is drawn from, so every step lines up. */
  x: number | null;
  /** The ready-made lesson, which needs no AI. */
  sample?: boolean;
  done?: boolean;
  updatedAt: number;
}

/** closed: just the button. ask: choosing a topic. teaching: a lesson is on. */
export type Phase = "closed" | "ask" | "teaching";
/** What it's busy with: thinking of the plan or an answer, or drawing on the board. */
export type Busy = "plan" | "think" | "draw" | null;

export interface TutorState {
  phase: Phase;
  lesson: Lesson | null;
  /** What the mascot is saying. */
  say: string;
  /** The small line above it: "Step 2 of 5 · Making a short link". */
  label: string;
  busy: Busy;
  error: string | null;
  /** The question box is open. */
  asking: boolean;
  /** Tucked away to the mascot alone, so the whole board shows. */
  small: boolean;
  /** Carry on to the next step by itself, like a presentation. Pause turns this off. */
  auto: boolean;
  /** Playing the lesson back: which part of the path is showing, and whether it moves on by itself. */
  playing: { at: number; auto: boolean } | null;
}

/** What the open whiteboard gives the tutor: a way to draw, and a way to read the board. */
export interface Painter {
  paint(section: Section, opts: { lessonId: string; part: number; x: number | null; signal: AbortSignal }): Promise<{ x: number }>;
  boardText(): string;
  /** Play: show the lesson only up to this part, drawing the part itself bit by bit. */
  replay(lessonId: string, part: number, signal: AbortSignal): Promise<void>;
  /** Play is over: show the whole board again. */
  endReplay(): void;
  /** Bring one part of an answer into view. */
  focus(lessonId: string, part: number): void;
  /** Every shape on the board, removed ones included, for the assistant to read and change. */
  elements(): readonly any[];
  /** Put changed shapes on the board, as one ⌘Z step, and bring `show` into view if it's out of it. */
  write(elements: readonly any[], files: Record<string, any>, show: string[]): void;
}

const KEY = "dovli.tutor.v1";
const KEEP = 20;
const EMPTY: TutorState = { phase: "closed", lesson: null, say: "", label: "", busy: null, error: null, asking: false, small: false, auto: true, playing: null };
const MAX_PATH = 40;

const states = new Map<string, TutorState>();
const painters = new Map<string, Painter>();
const running = new Map<string, AbortController>();
const retries = new Map<string, () => void>();
const listeners = new Set<() => void>();
let saved: Record<string, Lesson> | null = null;

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function lessons(): Record<string, Lesson> {
  if (saved) return saved;
  saved = {};
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    for (const [id, l] of Object.entries(raw ?? {}) as [string, any][]) {
      const plan = parsePlan(JSON.stringify(l?.plan ?? null));
      if (!plan || typeof l.topic !== "string") continue;
      saved[id] = {
        id: String(l.id ?? uid()),
        topic: l.topic,
        plan,
        index: Math.min(Number.isInteger(l.index) ? l.index : -1, plan.steps.length - 1),
        history: Array.isArray(l.history) ? l.history.filter((h: any) => h && typeof h.say === "string").slice(-12) : [],
        path: Array.isArray(l.path) ? l.path.filter((h: any) => h && typeof h.say === "string" && typeof h.label === "string").slice(0, MAX_PATH) : [],
        x: Number.isFinite(l.x) ? l.x : null,
        sample: !!l.sample,
        done: !!l.done,
        updatedAt: Number(l.updatedAt) || 0,
      };
    }
  } catch {
    /* start fresh */
  }
  return saved;
}

function persist() {
  try {
    const keep = Object.entries(lessons())
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, KEEP);
    saved = Object.fromEntries(keep);
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* full or private mode: the lesson lasts until the tab closes */
  }
}

const get = (pageId: string): TutorState => states.get(pageId) ?? EMPTY;

function set(pageId: string, patch: Partial<TutorState>) {
  const next = { ...get(pageId), ...patch };
  states.set(pageId, next);
  if ("lesson" in patch) {
    if (next.lesson) lessons()[pageId] = next.lesson;
    else delete lessons()[pageId];
    persist();
  }
  listeners.forEach((l) => l());
}

const stepLabel = (lesson: Lesson, index: number) =>
  lesson.plan.steps.length === 1 ? `Answer · ${lesson.plan.steps[index].title}` : `Step ${index + 1} of ${lesson.plan.steps.length} · ${lesson.plan.steps[index].title}`;

/** Time to take in what was just said: the voice finishing, or long enough to read it. */
async function takeIn(say: string, spoken: Promise<void>, signal: AbortSignal) {
  if (voice.on()) {
    await spoken;
    await wait(700, signal);
  } else await wait(Math.min(9000, Math.max(2600, say.length * 45)), signal);
}

/* ---------------------------------------------------------------- asking the AI */

class TutorError extends Error {}

/** One request to /api/ai/tutor. `onSay` gets the mascot's words as they are written. */
async function ask(body: Record<string, unknown>, onSay: (text: string) => void, signal: AbortSignal): Promise<any> {
  if (!allowanceLeft()) throw new TutorError("You've used this month's Dovli AI allowance. It resets on the 1st, or connect your own key in Settings → AI.");
  let res: Response;
  try {
    res = await aiFetch("/api/ai/tutor", { body: JSON.stringify(body), signal });
  } catch {
    if (signal.aborted) throw new DOMException("stopped", "AbortError");
    throw new TutorError("Couldn't reach Dovli. Check your connection and try again.");
  }
  if (!res.ok || !res.body || !(res.headers.get("content-type") ?? "").includes("ndjson")) {
    const data = await res.json().catch(() => ({}));
    throw new TutorError(data.error ?? "I can't answer right now. Please try again.");
  }
  let final: any = null;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const handle = (line: string) => {
    if (!line.trim()) return;
    let ev: any;
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.type === "say") onSay(String(ev.text ?? ""));
    else if (ev.type === "done" || ev.type === "error") final = ev;
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      lines.forEach(handle);
    }
    handle(buf);
  } catch {
    if (signal.aborted) throw new DOMException("stopped", "AbortError");
  }
  if (final?.tokens) countUsage(!!final.own, final.tokens, final.used, final.limit);
  if (!final) throw new TutorError("The answer was cut off. Please try again.");
  if (final.type === "error") throw new TutorError(final.error ?? "I couldn't finish that answer. Please try again.");
  return final;
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("stopped", "AbortError"));
    });
  });

/** The ready-made lesson "answers" like the AI does: a short think, then the words arrive. */
async function sampleStep(index: number, onSay: (text: string) => void, signal: AbortSignal): Promise<LessonStep> {
  const step = SAMPLE_STEPS[index];
  await wait(450, signal);
  const words = step.say.split(" ");
  for (let i = 1; i <= words.length; i += 3) {
    onSay(words.slice(0, i).join(" "));
    await wait(40, signal);
  }
  onSay(step.say);
  return parseStep(JSON.stringify(step));
}

/* ---------------------------------------------------------------- running a lesson */

/** Run one piece of work for a board; a newer one (or Stop) cancels it. Failures can be retried. */
function run(pageId: string, work: (signal: AbortSignal) => Promise<void>) {
  running.get(pageId)?.abort();
  voice.stop();
  const control = new AbortController();
  running.set(pageId, control);
  retries.set(pageId, () => run(pageId, work));
  set(pageId, { error: null, asking: false });
  work(control.signal)
    .then(() => {
      if (running.get(pageId) === control) retries.delete(pageId);
    })
    .catch((e) => {
      if (control.signal.aborted || e?.name === "AbortError") return;
      if (!(e instanceof TutorError)) console.error("[dovli] tutor", e);
      voice.stop();
      set(pageId, { busy: null, error: e instanceof TutorError ? e.message : "Something went wrong. Please try again." });
    })
    .finally(() => {
      if (running.get(pageId) === control) running.delete(pageId);
    });
}

/**
 * Say it, then draw it. Used for a step, a second explanation and an answer to a doubt.
 * Returns the lesson's path with this part added, for the caller to save.
 */
async function deliver(pageId: string, section: Omit<Section, "draw">, step: LessonStep, signal: AbortSignal, always = true, asked?: string): Promise<{ path: Lesson["path"]; spoken: Promise<void> }> {
  const lesson = get(pageId).lesson;
  if (!lesson) return { path: [], spoken: Promise.resolve() };
  set(pageId, { say: step.say, busy: "draw" });
  // Said aloud while it's drawn, when the voice is on.
  const spoken = voice.speak(step.say, { signal });
  const painter = painters.get(pageId);
  // A spoken answer with nothing to draw (a quick doubt) leaves the board alone.
  if (painter && (step.draw.length || always)) {
    const at = await painter.paint({ ...section, draw: step.draw }, { lessonId: lesson.id, part: lesson.path.length, x: lesson.x, signal });
    const now = get(pageId).lesson;
    if (now && now.id === lesson.id && now.x === null) set(pageId, { lesson: { ...now, x: at.x } });
  }
  return { path: [...lesson.path, { label: get(pageId).label, say: step.say, ...(asked ? { ask: asked } : {}) }].slice(0, MAX_PATH), spoken };
}

async function teach(pageId: string, index: number, signal: AbortSignal): Promise<void> {
  const lesson = get(pageId).lesson;
  if (!lesson) return;
  const title = lesson.plan.steps[index].title;
  const total = lesson.plan.steps.length;
  set(pageId, { phase: "teaching", busy: "think", say: "", label: stepLabel(lesson, index), small: false });
  const onSay = (text: string) => set(pageId, { say: text });
  const step = lesson.sample
    ? await sampleStep(index, onSay, signal)
    : parseStep(JSON.stringify((await ask({ task: "step", topic: lesson.topic, plan: lesson.plan, index, history: lesson.history }, onSay, signal)).step ?? {}));
  if (signal.aborted) return;
  const { path, spoken } = await deliver(pageId, { chip: total === 1 ? "ANSWER" : `STEP ${index + 1}`, heading: title, ...(index === 0 && total > 1 ? { lessonTitle: lesson.plan.title } : {}) }, step, signal);
  const now = get(pageId).lesson;
  if (!now || now.id !== lesson.id) return;
  const last = index === total - 1;
  set(pageId, {
    busy: null,
    lesson: { ...now, index, path, done: last, history: [...now.history, { title, say: step.say, drew: describeDraw(step.draw) }].slice(-12), updatedAt: Date.now() },
  });
  // Like a presentation: once this step has been said (or read), on to the next. Pause stops that.
  if (last || !get(pageId).auto) return;
  await takeIn(step.say, spoken, signal);
  if (get(pageId).auto && !signal.aborted) await teach(pageId, index + 1, signal);
}

export const tutor = {
  get,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },

  /** The open whiteboard plugs in here, and unplugs when it closes. */
  attach(pageId: string, painter: Painter) {
    painters.set(pageId, painter);
    return () => {
      if (painters.get(pageId) !== painter) return;
      painters.delete(pageId);
      // Leaving the board stops whatever was on its way; the lesson itself is kept.
      painter.endReplay();
      voice.stop();
      running.get(pageId)?.abort();
      running.delete(pageId);
      states.delete(pageId);
    };
  },

  /** A lesson kept from earlier on this board, if any. */
  saved: (pageId: string): Lesson | null => lessons()[pageId] ?? null,

  open(pageId: string) {
    const lesson = lessons()[pageId] ?? null;
    if (lesson && lesson.index >= 0) {
      // Pick the lesson up where it was left.
      const last = lesson.history[lesson.history.length - 1];
      states.set(pageId, { ...EMPTY, phase: "teaching", lesson, auto: false, say: last?.say ?? "", label: stepLabel(lesson, lesson.index) });
      listeners.forEach((l) => l());
    } else set(pageId, { ...EMPTY, phase: "ask", lesson: null });
  },

  close(pageId: string) {
    voice.stop();
    painters.get(pageId)?.endReplay();
    running.get(pageId)?.abort();
    retries.delete(pageId);
    const { lesson } = get(pageId);
    // A lesson that never got its first step is not worth keeping.
    states.set(pageId, { ...EMPTY });
    if (lesson && lesson.index < 0) {
      delete lessons()[pageId];
      persist();
    }
    listeners.forEach((l) => l());
  },

  setSmall: (pageId: string, small: boolean) => set(pageId, { small }),
  setAsking(pageId: string, asking: boolean) {
    // Typing a follow-up holds the answer where it is.
    if (asking) tutor.pause(pageId);
    set(pageId, { asking, error: null });
  },

  /**
   * Plan a lesson on a topic, then teach its first step. `onRequest` is for something the person typed:
   * it is called instead when the AI says it's a request to change something, not a question.
   */
  start(pageId: string, topic: string, onRequest?: () => void) {
    const clean = topic.trim().replace(/\s+/g, " ");
    if (!clean) return;
    run(pageId, async (signal) => {
      set(pageId, { phase: "teaching", lesson: null, busy: "plan", say: "", label: "Working out the answer", auto: true });
      const res = await ask({ task: "plan", topic: clean, ...(onRequest ? { typed: true } : {}) }, () => {}, signal);
      if (res.request && onRequest) {
        set(pageId, { ...EMPTY, phase: "ask" });
        return onRequest();
      }
      const plan = parsePlan(JSON.stringify(res.plan ?? null));
      if (!plan) throw new TutorError("I couldn't work out how to answer that. Try asking it another way.");
      set(pageId, { lesson: { id: uid(), topic: clean, plan, index: -1, history: [], path: [], x: null, updatedAt: Date.now() } });
      await teach(pageId, 0, signal);
    });
  },

  /** The ready-made lesson: works without AI. */
  startSample(pageId: string) {
    run(pageId, async (signal) => {
      set(pageId, { phase: "teaching", lesson: null, busy: "plan", say: "", label: "Working out the answer", auto: true });
      await wait(700, signal);
      set(pageId, { lesson: { id: uid(), topic: SAMPLE_TOPIC, plan: SAMPLE_PLAN, index: -1, history: [], path: [], x: null, sample: true, updatedAt: Date.now() } });
      await teach(pageId, 0, signal);
    });
  },

  /** On to the next step (and, from there, on by itself again). */
  next(pageId: string) {
    const { lesson, busy } = get(pageId);
    if (!lesson || busy || get(pageId).playing || lesson.index >= lesson.plan.steps.length - 1) return;
    set(pageId, { auto: true });
    run(pageId, (signal) => teach(pageId, lesson.index + 1, signal));
  },

  /** Whether the board is open and can be drawn on. */
  ready: (pageId: string) => painters.has(pageId),
  /** The open board itself, for the assistant to read and change. Null when it isn't on screen. */
  board: (pageId: string): Painter | null => painters.get(pageId) ?? null,

  /** Bring the part of the board a message is about into view. */
  focus(pageId: string, part: number) {
    const { lesson, playing, busy } = get(pageId);
    if (lesson && !playing && !busy) painters.get(pageId)?.focus(lesson.id, part);
  },

  /** Stay on this step: what's being drawn finishes, and nothing more starts until Continue. */
  pause(pageId: string) {
    const { busy } = get(pageId);
    set(pageId, { auto: false });
    // Between steps there's only the wait to stop.
    if (!busy) {
      running.get(pageId)?.abort();
      voice.stop();
    }
  },

  /** The same step, explained another way. */
  again(pageId: string) {
    const { lesson, busy } = get(pageId);
    if (!lesson || busy || lesson.index < 0) return;
    const index = lesson.index;
    const last = lesson.history[lesson.history.length - 1] ?? { say: "", drew: "" };
    run(pageId, async (signal) => {
      set(pageId, { auto: false, busy: "think", say: "", label: `Another way · ${lesson.plan.steps[index].title}` });
      const res = await ask({ task: "again", topic: lesson.topic, plan: lesson.plan, index, history: lesson.history, last }, (text) => set(pageId, { say: text }), signal);
      const step = parseStep(JSON.stringify(res.step ?? {}));
      const { path } = await deliver(pageId, { chip: "ANOTHER WAY", heading: lesson.plan.steps[index].title }, step, signal);
      const now = get(pageId).lesson;
      if (now && now.id === lesson.id) set(pageId, { busy: null, lesson: { ...now, path, history: [...now.history, { title: `${now.plan.steps[index].title} (again)`, say: step.say, drew: describeDraw(step.draw) }].slice(-12), updatedAt: Date.now() } });
    });
  },

  /** A question in the middle of the lesson. The AI reads the board first. */
  doubt(pageId: string, question: string, onRequest?: () => void) {
    const { lesson, busy, say, label } = get(pageId);
    const clean = question.trim().replace(/\s+/g, " ");
    if (!lesson || busy || !clean) return;
    const index = Math.max(0, lesson.index);
    run(pageId, async (signal) => {
      set(pageId, { auto: false, busy: "think", say: "", label: "Your question" });
      const board = painters.get(pageId)?.boardText() ?? "";
      const res = await ask({ task: "doubt", topic: lesson.topic, plan: lesson.plan, index, history: lesson.history, question: clean, board, ...(onRequest ? { typed: true } : {}) }, (text) => set(pageId, { say: text }), signal);
      if (res.request && onRequest) {
        set(pageId, { busy: null, say, label });
        return onRequest();
      }
      const step = parseStep(JSON.stringify(res.step ?? {}));
      const { path } = await deliver(pageId, { chip: "YOUR QUESTION", heading: clean.length > 90 ? `${clean.slice(0, 88).trimEnd()}…` : clean }, step, signal, false, clean);
      const now = get(pageId).lesson;
      if (now && now.id === lesson.id) set(pageId, { busy: null, lesson: { ...now, path, history: [...now.history, { title: `Question: ${clean.slice(0, 80)}`, say: step.say, drew: describeDraw(step.draw) }].slice(-12), updatedAt: Date.now() } });
    });
  },

  /**
   * Play the lesson back from the start (or from `at`): the board empties to that point and each
   * part is drawn again while its words are said, like watching the lesson being taught. Nothing on
   * the board is changed: when play ends, everything is shown again.
   */
  play(pageId: string, at = 0, auto = true) {
    const { lesson, busy, playing } = get(pageId);
    if (!lesson || !lesson.path.length || (busy && !playing)) return;
    const part = Math.min(Math.max(0, at), lesson.path.length - 1);
    running.get(pageId)?.abort();
    voice.stop();
    const control = new AbortController();
    running.set(pageId, control);
    const { signal } = control;
    const spoken = voice.speak(lesson.path[part].say, { signal });
    set(pageId, { phase: "teaching", small: false, asking: false, error: null, busy: "draw", playing: { at: part, auto }, say: lesson.path[part].say, label: lesson.path[part].label });
    (async () => {
      await painters.get(pageId)?.replay(lesson.id, part, signal);
      if (signal.aborted) return;
      set(pageId, { busy: null });
      const now = get(pageId).playing;
      if (!now?.auto) return;
      // Time to read what was said, then on to the next part. The last part just stays.
      if (part >= lesson.path.length - 1) return set(pageId, { playing: { at: part, auto: false } });
      await takeIn(lesson.path[part].say, spoken, signal);
      if (get(pageId).playing?.auto) tutor.play(pageId, part + 1, true);
    })()
      .catch((e) => {
        if (!signal.aborted && e?.name !== "AbortError") console.error("[dovli] tutor play", e);
      })
      .finally(() => {
        if (running.get(pageId) === control) running.delete(pageId);
      });
  },

  /** Pause or carry on. Carrying on from the last part starts again from the first. */
  playPause(pageId: string) {
    const { playing, lesson } = get(pageId);
    if (!playing || !lesson) return;
    if (playing.auto) {
      // The part being drawn finishes; it just doesn't move on.
      set(pageId, { playing: { ...playing, auto: false } });
      voice.stop();
    } else tutor.play(pageId, playing.at >= lesson.path.length - 1 ? 0 : playing.at + 1, true);
  },

  /** Step to the part before or after, and stay there. */
  playStep(pageId: string, by: number) {
    const { playing, lesson } = get(pageId);
    if (!playing || !lesson) return;
    const to = playing.at + by;
    if (to >= 0 && to < lesson.path.length) tutor.play(pageId, to, false);
  },

  /** Stop playing: the whole board shows again, and the lesson is where it was. */
  playStop(pageId: string) {
    const { playing, lesson } = get(pageId);
    if (!playing) return;
    running.get(pageId)?.abort();
    voice.stop();
    painters.get(pageId)?.endReplay();
    const last = lesson?.history[lesson.history.length - 1];
    set(pageId, { playing: null, busy: null, auto: false, say: last?.say ?? "", label: lesson && lesson.index >= 0 ? stepLabel(lesson, lesson.index) : "" });
  },

  /** Try the thing that failed once more. */
  retry(pageId: string) {
    retries.get(pageId)?.();
  },

  /** End this lesson and choose a new topic. What's on the board stays. */
  restart(pageId: string) {
    voice.stop();
    painters.get(pageId)?.endReplay();
    running.get(pageId)?.abort();
    retries.delete(pageId);
    set(pageId, { ...EMPTY, phase: "ask", lesson: null });
  },
};

export function useTutor(pageId: string): TutorState {
  return useSyncExternalStore(tutor.subscribe, () => get(pageId), () => EMPTY);
}
