// The assistant panel's state: conversations, sending messages, and applying the changes the AI
// suggests: to the open page or whiteboard, and to the rest of the workspace. Modelled on Craft's Assistant:
//   - a conversation beside the page, kept in history for 30 days (on this device);
//   - two modes: "suggest" shows the changes first and waits for Apply (Craft's Explore), "edit"
//     makes them straight away (Craft's Execute);
//   - every change the assistant makes is one step: ⌘Z in the page, or Undo in the chat, takes it back.
//
//   - it can ask to read other pages before it answers: the app sends them and asks again, a few at most.
//
// The checking and applying itself is pure and tested (assistantCore.ts for a page's text, boardCore.ts
// for a whiteboard, workspaceCore.ts for pages and for Undo); this file does the I/O.

import { useSyncExternalStore } from "react";
import { blockToMarkdown, childrenOf, displayTitle, flattenBlocks, flowchartToMermaid, markdownToBlocks, mermaidScene, own, type Page } from "@dovli/core";
import { REVIEWS, describeChange, findLoose, flowchartSummary, pageListing, type Change, type Refs, type Review, type ReviewFocus, type TextDiagram } from "./assistantCore";
import { boardListing, touchedShapes, type DrawnDiagram } from "./boardCore";
import { drawingNeedsApply, findPage, lookOf, needsApply, pageChange, planChanges, settle, takeBack, workspaceMap, type Plan, type Shown, type Snapshot, type Waits } from "./workspaceCore";
import { aiFetch, allowanceLeft, countUsage } from "./ai";
import { settings } from "./settings";
import { store } from "./store";
import { tutor } from "./tutor";
import { getActiveEditor, ui } from "./ui";
import { toast } from "@dovli/ui";

export type AssistantMode = "suggest" | "edit";

export interface Turn {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: number;
  /** The changes the AI asked for (assistant turns). */
  changes?: Change[];
  /** Changes the person unticked before applying. */
  off?: number[];
  status?: "pending" | "applied" | "discarded" | "undone";
  /** What happened when applied, in plain words. */
  done?: string[];
  skipped?: string[];
  /** The page's block ids the AI saw, in order ("b1" is the first), so changes can be applied later. */
  ids?: string[];
  truncated?: boolean;
  /** The pages and shapes its changes name ("p3", "s1"). */
  refs?: Refs;
  /** Why these changes wait for Apply although the mode is Edit, in words for the person. */
  waits?: string;
  /** The web addresses it would add that the person didn't ask for (pictures, previews, links), when it waits for that. */
  loads?: string[];
  /** Titles of the pages it is reading before it answers, while streaming. */
  reading?: string[];
  /** On a whiteboard: where in the guide's answer this came, so the two read as one conversation. */
  after?: { lesson: string; part: number };
  /** A failed request: shown in red, never sent back to the AI. */
  error?: boolean;
  /** The answer is still arriving. */
  streaming?: boolean;
  /** How many changes are being written, while streaming. */
  preparing?: number;
  /** The text the person had selected when they sent this (user turns). */
  quote?: string;
  /** A document review: the findings, each with its fix (an index into changes). */
  review?: Review;
  /** What kind of request this answers, while it streams ("review" shows "Reviewing…"). */
  task?: "review";
}

/** Text selected in the open page, shown above the message box and sent with the next message. */
export interface PageSelection {
  pageId: string;
  /** What's selected, for the AI: the text, or a whole block written out (a flowchart as Mermaid). */
  text: string;
  blockIds: string[];
  /** Text, one whole block that isn't text (a flowchart, picture, table…), or several blocks. */
  kind?: "text" | "flowchart" | "block" | "blocks";
  /** For the chip: "Selected text · 12 words", "Selected flowchart". */
  label?: string;
  /** For the chip: a short, readable version of `text`. */
  preview?: string;
}

export interface Chat {
  id: string;
  /** The page the conversation is about. */
  pageId: string | null;
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: Turn[];
}

interface State {
  chats: Chat[];
  /** The open conversation, or null for a fresh one. */
  current: string | null;
  /** The page "New conversation" was pressed on: it starts fresh instead of picking up the last chat. */
  fresh: string | null;
  busy: boolean;
  selection: PageSelection | null;
}

const KEY = "dovli.assistant.v1";
const KEEP_DAYS = 30;
const MAX_CHATS = 60;
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

let state: State = { chats: [], current: null, fresh: null, busy: false, selection: null };
/** A chat left for less than this is picked up again when you come back to its page. */
const RESUME_MS = 30 * 60_000;
let loaded = false;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>, save = true) => {
  state = { ...state, ...patch };
  if (save) persist();
  listeners.forEach((l) => l());
};

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    const since = Date.now() - KEEP_DAYS * 86_400_000;
    state = {
      ...state,
      chats: (Array.isArray(raw) ? raw : [])
        .filter((c: Chat) => c && Array.isArray(c.turns) && c.updatedAt > since)
        // An answer cut off by closing the tab: say so instead of waiting forever.
        .map((c: Chat) => ({ ...c, turns: c.turns.map((t) => (t.streaming ? { ...t, streaming: false, error: true, text: t.text || "This answer was interrupted." } : t)) })),
    };
  } catch {
    /* start fresh */
  }
}

function persist() {
  try {
    const keep = state.chats.filter((c) => c.turns.length).slice(0, MAX_CHATS);
    localStorage.setItem(KEY, JSON.stringify(keep));
  } catch {
    /* full or private mode: history lasts until the tab closes */
  }
}

/* What each answer changed, for Undo. Kept in memory only (a page can be big). */
const snapshots = new Map<string, Snapshot>();
/** Answers being carried out right now, so a second press of Apply does nothing. */
const applying = new Set<string>();

/* ---------------------------------------------------------------- reading */

export const assistant = {
  get: () => state,
  subscribe(l: () => void) {
    load();
    listeners.add(l);
    return () => listeners.delete(l);
  },
  chat(): Chat | null {
    return state.chats.find((c) => c.id === state.current) ?? null;
  },
  /** The conversation to show for a page: the open one if it's about this page, else a recent one about it. */
  chatFor(pageId: string | null): Chat | null {
    const open = assistant.chat();
    if (open && open.pageId === pageId) return open;
    if (state.fresh === (pageId ?? "")) return null;
    return state.chats.find((c) => c.pageId === pageId && c.turns.length && Date.now() - c.updatedAt < RESUME_MS) ?? null;
  },
  /** Open or close the panel. */
  toggle(open = !ui.get().assistant) {
    load();
    ui.set({ assistant: open });
  },
  /** Open the drawer and send this message about the open page. */
  ask(text: string) {
    load();
    ui.set({ assistant: true });
    void send(text);
  },
  /** "Ask AI" over selected text: open the drawer with the selection attached, ready to type. */
  askAboutSelection() {
    load();
    const page = openPage();
    const editor = page ? editorFor(page.id) : null;
    const sel = editor && page ? readSelection(editor, page.id) : null;
    if (sel) set({ selection: sel }, false);
    ui.set({ assistant: true });
    window.dispatchEvent(new Event("dovli:assistant-focus"));
  },
  newChat() {
    set({ current: null, fresh: openPage()?.id ?? "" });
  },
  openChat(id: string) {
    set({ current: id, fresh: null });
  },
  deleteChat(id: string) {
    set({
      chats: state.chats.filter((c) => c.id !== id),
      current: state.current === id ? null : state.current,
    });
  },
  canUndo: (turnId: string) => snapshots.has(turnId),
  review: startReview,
  keepReviewNote,
  findQuote,
  drawDiagram,
  setSelection(sel: PageSelection | null) {
    const same = sel && state.selection && sel.pageId === state.selection.pageId && sel.text === state.selection.text && sel.blockIds.join() === state.selection.blockIds.join();
    if (!same && (sel || state.selection)) set({ selection: sel }, false);
  },
  send,
  apply: (turnId: string) => apply(turnId),
  discard,
  undo,
  toggleChange,
};

export function useAssistant<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    assistant.subscribe,
    () => select(state),
    () => select(state),
  );
}

/* ---------------------------------------------------------------- the open page */

/** The page or whiteboard on screen. */
function openPage(): Page | null {
  const s = store.get();
  const p = s.route.name === "page" ? s.pages[s.route.id] : undefined;
  return p && !p.deletedAt ? p : null;
}

/** The page on screen, when it's one with text in it. */
function openDoc(): Page | null {
  const p = openPage();
  return p?.kind === "doc" ? p : null;
}

/** The live editor of a page, when that page is on screen. */
function editorFor(pageId: string | null): any {
  const s = store.get();
  return pageId && s.route.name === "page" && s.route.id === pageId ? getActiveEditor() : null;
}

/** The page's blocks as they are right now: from the editor when it's open (it may hold unsaved typing). */
function currentBlocks(page: Page): any[] {
  const editor = editorFor(page.id);
  return (editor?.document as any[]) ?? page.blocks ?? [];
}

/** A whiteboard's shapes as they are right now: from the board when it's open, else as saved. Null for a template's outline that isn't shapes yet. */
function shapesNow(page: Page): readonly any[] | null {
  const open = tutor.board(page.id);
  if (open) return open.elements();
  const board = page.board ?? {};
  return board.elements?.length || !board.skeleton?.length ? (board.elements ?? []) : null;
}

/** The same, with a template's outline made into real shapes, as opening it would. */
async function currentShapes(page: Page): Promise<readonly any[]> {
  const now = shapesNow(page);
  if (now) return now;
  await import("./excalidraw");
  const { convertToExcalidrawElements } = await import("@excalidraw/excalidraw");
  return convertToExcalidrawElements(page.board!.skeleton as any, { regenerateIds: false }) as any[];
}

/** Every page, with these ones as they are on screen right now (they may hold changes not saved yet). `outlines` are shapes for boards that have none. */
function pagesOnScreen(ids: string[], outlines = new Map<string, readonly any[]>()): Record<string, Page> {
  const pages = { ...store.get().pages };
  for (const id of new Set(ids)) {
    const p = pages[id];
    if (!p) continue;
    pages[id] = p.kind === "board" ? { ...p, board: { ...p.board, elements: [...(shapesNow(p) ?? outlines.get(id) ?? [])] } } : { ...p, blocks: currentBlocks(p) };
  }
  return pages;
}

/** The same, once any outlines are made into shapes. That can take a while, so every page is read after it: what's typed meanwhile counts. */
async function pagesNow(ids: string[]): Promise<Record<string, Page>> {
  const outlines = new Map<string, readonly any[]>();
  for (const id of new Set(ids)) {
    const p = store.get().pages[id];
    if (p?.kind === "board" && !shapesNow(p)) outlines.set(id, await currentShapes(p));
  }
  return pagesOnScreen(ids, outlines);
}

/** Diagrams in an answer that go on a whiteboard, drawn as real shapes. */
async function drawDiagrams(changes: Change[]): Promise<(code: string) => DrawnDiagram> {
  const drawn = new Map<string, DrawnDiagram>();
  for (const c of changes) {
    if (!("mermaid" in c) || !c.mermaid || drawn.has(c.mermaid)) continue;
    await import("./excalidraw");
    const kit = await import("@dovli/editor/excalidraw-kit");
    drawn.set(c.mermaid, await kit.sceneFromMermaid(c.mermaid).then(kit.parseScene, () => null));
  }
  return (code) => drawn.get(code) ?? null;
}

/* ---------------------------------------------------------------- talking to the AI */

function update(chatId: string, fn: (c: Chat) => Chat, save = true) {
  set({ chats: state.chats.map((c) => (c.id === chatId ? fn(c) : c)) }, save);
}

function patchTurn(chatId: string, turnId: string, patch: Partial<Turn>, save = true) {
  update(chatId, (c) => ({
    ...c,
    updatedAt: Date.now(),
    turns: c.turns.map((t) => (t.id === turnId ? { ...t, ...patch } : t)),
  }), save);
}

/** An earlier assistant turn as the AI sees it again: its reply, plus what became of its changes. */
function asHistory(t: Turn): string {
  if (t.role === "user") return t.text;
  const n = t.changes?.length ?? 0;
  const what = !n
    ? ""
    : t.status === "applied"
      ? ` (Changes applied: ${(t.done ?? []).join(", ") || "none"}.)`
      : t.status === "pending"
        ? " (Changes suggested, not applied yet.)"
        : t.status === "undone"
          ? " (Changes applied, then undone.)"
          : " (Changes discarded.)";
  return JSON.stringify({ reply: t.text + what, changes: [] });
}

/** A failed request, in words for the person. */
class AssistantError extends Error {}

/** One request. `onLine` gets each line of the answer as it arrives; the last one is returned. */
async function request(body: object, onLine: (ev: any) => void): Promise<any> {
  let res: Response;
  try {
    res = await aiFetch("/api/ai/assistant", { body: JSON.stringify(body) });
  } catch {
    throw new AssistantError("Couldn't reach the assistant. Check your connection and try again.");
  }
  if (!res.ok || !res.body || !(res.headers.get("content-type") ?? "").includes("ndjson")) {
    const data = await res.json().catch(() => ({}));
    throw new AssistantError(data.error ?? "The assistant isn't available right now. Please try again.");
  }
  let final: any = null;
  try {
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
      if (ev.type === "done" || ev.type === "error") final = ev;
      else onLine(ev);
    };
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
    /* cut off: handled below */
  }
  if (!final) throw new AssistantError("The answer was cut off. Please try again.");
  if (final.type === "error") throw new AssistantError(final.error ?? "The assistant couldn't finish that. Please try again.");
  countUsage(!!final.own, final.tokens ?? 0, final.used, final.limit);
  return final;
}

/** How many times it can ask to read pages for one message, and how much of them it gets in all. */
const READ_ROUNDS = 2;
const READ_CHARS = 24_000;

/** What the AI sees of a page or whiteboard, numbered on from what it was shown before. */
async function showPage(page: Page, shown: Shown[], maxChars?: number) {
  if (page.kind === "board") {
    const l = boardListing(await currentShapes(page), shown.reduce((n, s) => n + s.shapes.length, 0), maxChars);
    shown.push({ pageId: page.id, blocks: [], shapes: l.ids.map((id, i) => ({ id, label: l.labels[i] })), truncated: l.truncated });
    return l;
  }
  const l = pageListing(currentBlocks(page), maxChars, shown.reduce((n, s) => n + s.blocks.length, 0));
  shown.push({ pageId: page.id, blocks: l.ids, shapes: [], truncated: l.truncated });
  return l;
}

/** `onExplain` is for a message on a whiteboard: called instead when it turns out to be a question for the guide. */
async function send(text: string, opts: { review?: ReviewFocus; onExplain?: () => void } = {}) {
  load();
  const message = text.trim();
  if (!message || state.busy) return;
  const page = openPage();
  const pageId = page?.id ?? null;

  // A conversation belongs to one page. Moving to another page starts a new one.
  let chat = assistant.chatFor(pageId);
  if (chat) set({ current: chat.id, fresh: null }, false);
  else {
    chat = {
      id: uid(),
      pageId,
      title: message.slice(0, 80),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      turns: [],
    };
    set({ chats: [chat, ...state.chats], current: chat.id, fresh: null });
  }
  const chatId = chat.id;
  const selection = state.selection?.pageId === pageId ? state.selection : null;
  const lesson = page?.kind === "board" ? tutor.get(page.id).lesson : null;
  const after = lesson ? { after: { lesson: lesson.id, part: lesson.path.length } } : {};
  const userTurn: Turn = { id: uid(), role: "user", text: message, at: Date.now(), ...(selection ? { quote: (selection.preview ?? selection.text).slice(0, 400) } : {}), ...after };
  update(chatId, (c) => ({ ...c, updatedAt: Date.now(), turns: [...c.turns, userTurn] }));
  set({ selection: null }, false);

  const answerId = uid();
  const fail = (msg: string) => {
    const turn: Turn = { id: answerId, role: "assistant", text: msg, at: Date.now(), error: true, ...after };
    update(chatId, (c) => ({ ...c, turns: c.turns.some((t) => t.id === answerId) ? c.turns.map((t) => (t.id === answerId ? turn : t)) : [...c.turns, turn] }));
    set({ busy: false }, false);
  };
  if (!allowanceLeft()) return fail("You've used this month's Dovli AI allowance. It resets on the 1st, or connect your own key in Settings → AI.");

  set({ busy: true }, false);

  // What the AI sees: the pages there are, the open one as numbered blocks (or shapes), what's
  // selected, where the cursor is, and the pages inside it.
  const pages = store.get().pages;
  const map = workspaceMap(pages, pageId, message);
  const shown: Shown[] = [];
  const history = (assistant.chat()?.turns ?? []).filter((t) => !t.error && !t.streaming).slice(-14);
  const prefs = settings.get();
  let final: any;
  let settled: ReturnType<typeof settle>;
  try {
    const listing = page ? await showPage(page, shown) : null;
    const ids = shown[0]?.blocks ?? [];
    const short = (id: string) => {
      const i = ids.indexOf(id);
      return i >= 0 ? `b${i + 1}` : null;
    };
    let selected = (selection?.blockIds ?? []).map(short).filter((x): x is string => !!x);
    let cursor: string | null = null;
    try {
      const editor = editorFor(pageId);
      if (!selected.length) selected = ((editor?.getSelection()?.blocks ?? []) as { id: string }[]).map((b) => short(b.id)).filter((x): x is string => !!x);
      cursor = editor ? short(editor.getTextCursorPosition().block.id) : null;
    } catch {
      /* no cursor in the page */
    }
    const body = {
      ...(opts.review ? { task: { type: "review", focus: opts.review } } : {}),
      messages: history.map((t) => ({ role: t.role, content: asHistory(t) })),
      workspace: map.text,
      page:
        page?.kind === "doc" && listing
          ? {
              title: displayTitle(page),
              listing: listing.text,
              truncated: listing.truncated,
              selected,
              selectedText: selection?.text.slice(0, 4000) ?? "",
              cursor,
              children: childrenOf(pages, page.id).map((k) => displayTitle(k)),
              look: lookOf(page),
            }
          : null,
      ...(page?.kind === "board" && listing ? { board: { title: displayTitle(page), listing: listing.text, truncated: listing.truncated }, handed: !opts.onExplain } : {}),
      mode: prefs.assistantMode,
      preferences: prefs.assistantPrefs,
      today: (() => {
        const d = new Date();
        const day = d.toLocaleDateString("en", { weekday: "long" });
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${day}`;
      })(),
    };

    // The answer arrives line by line: the reply as it's written, then the changes. When it asks to
    // read other pages first, they're sent and it's asked again.
    update(chatId, (c) => ({ ...c, updatedAt: Date.now(), turns: [...c.turns, { id: answerId, role: "assistant", text: "", at: Date.now(), streaming: true, ...(opts.review ? { task: "review" as const } : {}), ...after }] }), false);
    const reads: { id: string; title: string; kind: string; listing: string; truncated: boolean }[] = [];
    let left = READ_CHARS;
    for (let round = 0; ; round++) {
      const last = round === READ_ROUNDS;
      final = await request({ ...body, reads, ...(last ? { lastRound: true } : {}) }, (ev) => {
        if (ev.type === "reply") patchTurn(chatId, answerId, { text: String(ev.text ?? "") }, false);
        else if (ev.type === "progress") patchTurn(chatId, answerId, { preparing: Number(ev.changes) || 0 }, false);
      });
      if (last || !final.read?.length) break;
      const wanted = [...new Set((final.read as string[]).map((r) => findPage(pages, map.ids, r)))].filter((id): id is string => !!id && !shown.some((s) => s.pageId === id));
      // Nothing it can be given (already shown, or not there): it has to answer with what it has.
      if (!wanted.length || left < 500) round = READ_ROUNDS - 1;
      patchTurn(chatId, answerId, { text: "", reading: wanted.map((id) => displayTitle(pages[id])) }, false);
      for (const id of wanted) {
        if (left < 500) break;
        if (!map.ids.includes(id)) map.ids.push(id);
        const l = await showPage(pages[id], shown, Math.min(left, 12_000));
        left -= l.text.length;
        reads.push({ id: `p${map.ids.indexOf(id) + 1}`, title: displayTitle(pages[id]), kind: pages[id].kind, listing: l.text, truncated: l.truncated });
      }
    }
    settled = settle(Array.isArray(final.changes) ? final.changes : [], { pages, openId: pageId, ids: map.ids, shown });
  } catch (e) {
    if (!(e instanceof AssistantError)) console.error("[dovli] assistant", e);
    return fail(e instanceof AssistantError ? e.message : "The assistant couldn't finish that. Please try again.");
  }

  if (final.explain && opts.onExplain) {
    // A question after all: the guide answers it, so it isn't shown here as well.
    update(chatId, (c) => ({ ...c, turns: c.turns.filter((t) => t.id !== answerId && t.id !== userTurn.id) }));
    set({ busy: false }, false);
    return opts.onExplain();
  }
  const { changes, refs } = settled;
  // Opening a page changes nothing, so the mode doesn't matter. Review fixes always wait for the person to
  // pick them, and some changes wait even in Edit mode (see needsApply).
  const opening = changes.length > 0 && changes.every((c) => c.op === "open_page");
  patchTurn(chatId, answerId, {
    text: String(final.reply ?? "").trim() || (changes.length ? "Here's what I'd change." : "I'm not sure how to help with that."),
    streaming: false,
    preparing: undefined,
    reading: undefined,
    changes,
    ids: shown.flatMap((s) => s.blocks),
    refs,
    truncated: !!shown.find((s) => s.pageId === pageId)?.truncated,
    status: changes.length ? "pending" : undefined,
    ...(final.review && typeof final.review === "object" ? { review: final.review as Review } : {}),
  });
  set({ busy: false }, false);
  const said = history.filter((t) => t.role === "user").map((t) => t.text);
  if (opening || (changes.length && prefs.assistantMode === "edit" && !opts.review)) await apply(answerId, { said, waits: final.waits });
}

/** Words in a list of inline content (text, links, page links). */
const inlineWords = (content: unknown): string =>
  (Array.isArray(content) ? content : [])
    .map((c: any) => (typeof c === "string" ? c : c.type === "text" ? c.text : c.type === "link" ? (c.content ?? []).map((x: any) => x.text).join("") : (c.props?.title ?? "")))
    .join("")
    .trim();

const TEXT_TYPES = new Set(["paragraph", "heading", "bulletListItem", "numberedListItem", "checkListItem", "toggleListItem", "quote", "callout", "codeBlock", "small"]);
const KIND_NAMES: Record<string, string> = {
  flowchart: "flowchart",
  table: "table",
  codeBlock: "code block",
  image: "picture",
  video: "video",
  audio: "audio clip",
  file: "file",
  pdf: "PDF",
  embed: "link preview",
  subpage: "page card",
  dataTable: "data table",
};

/** One block written out for the AI (and a short version for the chip). */
function describeBlock(b: any): { text: string; preview: string } {
  if (TEXT_TYPES.has(b?.type)) {
    const t = inlineWords(b.content);
    return { text: t, preview: t };
  }
  if (b?.type === "flowchart") {
    const mermaid = flowchartToMermaid(String(b.props?.scene ?? ""));
    return mermaid
      ? { text: `Flowchart (as Mermaid):\n\`\`\`mermaid\n${mermaid}\n\`\`\``, preview: `Flowchart: ${flowchartSummary(mermaid) || "boxes and arrows"}` }
      : { text: "An empty flowchart", preview: "Empty flowchart" };
  }
  if (b?.type === "table") {
    const rows: any[] = b.content?.rows ?? [];
    const cell = (c: any) => inlineWords(Array.isArray(c) ? c : c?.content);
    const t = rows.map((r) => (r.cells ?? []).map(cell).join(" | ")).join("\n");
    return { text: `Table:\n${t}`, preview: t.replace(/\n/g, " · ") };
  }
  if (b?.type === "subpage") {
    const p = own(store.get().pages, String(b.props?.pageId));
    const t = `Page card: “${p ? displayTitle(p) : "a page"}”`;
    return { text: t, preview: t };
  }
  const name = KIND_NAMES[b?.type] ?? "block";
  const about = b?.props?.caption || b?.props?.name || b?.props?.title || b?.props?.url || "";
  const t = `${name[0].toUpperCase()}${name.slice(1)}${about ? `: ${about}` : ""}`;
  return { text: t, preview: t };
}

/**
 * What's selected in a page's editor, or null when nothing is: selected text, or whole blocks
 * (a flowchart or picture clicked on, blocks picked with their handle) written out for the AI.
 */
export function readSelection(editor: any, pageId: string): PageSelection | null {
  try {
    let picked: any[] = editor.getSelection()?.blocks ?? [];
    // A whole block selected (clicking a flowchart or picture, or its handle): the editor reports
    // no selection for these, so find the block from the selected node.
    const sel = editor.prosemirrorView?.state.selection;
    if (!picked.length && sel && "node" in sel && sel.node) {
      const dom = editor.prosemirrorView.nodeDOM(sel.from) as HTMLElement | null;
      const id = dom?.getAttribute?.("data-id") ?? dom?.closest?.("[data-id]")?.getAttribute("data-id");
      const block = id ? editor.getBlock(id) : null;
      if (block) picked = [block];
    }
    const typed = String(editor.getSelectedText() ?? "").trim();
    const allText = picked.every((b) => TEXT_TYPES.has(b.type));
    // Some text inside one text block.
    if (typed && allText && picked.length <= 1) {
      const blocks = picked.length ? picked : [editor.getTextCursorPosition().block];
      const words = typed.split(/\s+/).filter(Boolean).length;
      return { pageId, kind: "text", text: typed.slice(0, 4000), preview: typed, label: `Selected text · ${words} ${words === 1 ? "word" : "words"}`, blockIds: blocks.map((b: any) => b.id) };
    }
    if (!picked.length) return null;
    // Whole blocks, one line (or section) each.
    const parts = picked.map(describeBlock).filter((p) => p.text);
    if (!parts.length) return null;
    const text = parts.map((p) => p.text).join("\n");
    const one = picked.length === 1 && !TEXT_TYPES.has(picked[0].type);
    const words = text.split(/\s+/).filter(Boolean).length;
    return {
      pageId,
      kind: one ? (picked[0].type === "flowchart" ? "flowchart" : "block") : allText ? "text" : "blocks",
      text: text.slice(0, 6000),
      preview: parts.map((p) => p.preview).join("\n"),
      label: one ? `Selected ${KIND_NAMES[picked[0].type] ?? "block"}` : allText ? `Selected text · ${words} words` : `Selected · ${picked.length} blocks`,
      blockIds: picked.map((b: any) => b.id),
    };
  } catch {
    return null;
  }
}

/** Scroll the page to a block and make it glow for a moment. */
export function revealBlock(id: string) {
  requestAnimationFrame(() => {
    const el = document.querySelector(`.bn-block-outer[data-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.remove("dovli-assistant-flash");
    void (el as HTMLElement).offsetWidth; // restart the glow
    el.classList.add("dovli-assistant-flash");
    setTimeout(() => el.classList.remove("dovli-assistant-flash"), 1600);
  });
}

/* ---------------------------------------------------------------- changing the page */

function findTurn(turnId: string): { chat: Chat; turn: Turn } | null {
  for (const chat of state.chats) {
    const turn = chat.turns.find((t) => t.id === turnId);
    if (turn) return { chat, turn };
  }
  return null;
}

/** Put blocks into a page: through its editor when it's open (one ⌘Z step), else straight into the store. */
function writeBlocks(pageId: string, blocks: any[]) {
  const editor = editorFor(pageId);
  if (editor) {
    const next = blocks.length ? blocks : [{ type: "paragraph" }];
    // Exactly these blocks: the editor would make a link of an address at the end of a line by itself.
    const run = (tr?: any) => {
      tr?.setMeta("preventAutolink", true);
      editor.replaceBlocks(editor.document, next);
    };
    if (typeof editor.transact === "function") editor.transact(run);
    else run();
  } else {
    store.updatePage(pageId, { blocks });
  }
}

function toggleChange(turnId: string, index: number) {
  const found = findTurn(turnId);
  if (!found || found.turn.status !== "pending") return;
  const off = new Set(found.turn.off ?? []);
  if (off.has(index)) off.delete(index);
  else off.add(index);
  patchTurn(found.chat.id, turnId, { off: [...off] });
}

/** Put changed shapes on a whiteboard: through the board when it's open (one ⌘Z step), else straight into the store. */
function writeBoard(pageId: string, board: NonNullable<Page["board"]>, show: string[] = []) {
  const open = tutor.board(pageId);
  if (open) open.write(board.elements ?? [], board.files ?? {}, show);
  else store.updatePage(pageId, { board: { ...board, elements: (board.elements ?? []).filter((e) => !e.isDeleted) } });
}

/** Make everything in a plan real, noting each thing in `snap` as soon as it's done. */
function carryOut(plan: Plan, before: Record<string, Page>, snap: Snapshot) {
  for (const p of plan.create) {
    snap.created.push({ id: p.id, after: {} });
    store.createPage(p);
    if (plan.edit[p.id]) store.updatePage(p.id, plan.edit[p.id]);
  }
  for (const [id, { blocks, board, ...fields }] of Object.entries(plan.edit)) {
    if (!before[id]) continue; // made just now: already done
    const note = (parts: string[]) => {
      const page = store.get().pages[id];
      const change = pageChange(id, before[id], page.kind === "doc" ? { ...page, blocks: currentBlocks(page) } : page, parts);
      if (change) snap.pages.push(change);
    };
    if (blocks) {
      if (JSON.stringify(blocks) !== JSON.stringify(before[id].blocks ?? [])) writeBlocks(id, blocks);
      note(["blocks"]);
    }
    if (board) {
      // A copy: the board changes its shapes in place when they're dragged or resized.
      const shapes = structuredClone(touchedShapes(before[id].board?.elements ?? [], board.elements ?? []));
      writeBoard(id, board, plan.shapes[id]);
      snap.boards.push({ id, shapes });
    }
    const keys = Object.keys(fields);
    // Starring a page isn't an edit of it.
    if (keys.length) store.updatePage(id, fields, keys.some((k) => k !== "favorite"));
    note(keys);
  }
  for (const [id, parentId] of plan.move) {
    const was = before[id];
    store.movePage(id, parentId);
    const after = { parentId: store.get().pages[id].parentId };
    const moved = snap.pages.find((p) => p.id === id && "parentId" in p.after);
    if (moved) moved.after = after; // moved twice: back to where it was first
    else if (was && was.parentId !== after.parentId) snap.pages.push({ id, before: { parentId: was.parentId, order: was.order }, after });
  }
  if (plan.theme) {
    snap.theme = { before: settings.get().theme, after: plan.theme };
    settings.set({ theme: plan.theme });
  }
  for (const id of plan.trash) if (store.trashPage(id).length) snap.trashed.push({ id, at: store.get().pages[id].deletedAt! });
  // The new pages as the answer left them: one may have been moved after it was made.
  for (const c of snap.created) c.after = structuredClone(store.get().pages[c.id]);
}

/** Put back everything in a snapshot. When that would lose something newer it does nothing, and the answer is the title of that page. */
function putBack(snap: Snapshot, pages: Record<string, Page>): string | null {
  const back = takeBack(snap, pages, settings.get().theme);
  if ("conflict" in back) return back.conflict;
  store.restorePages(back.restore);
  for (const [id, { blocks, ...fields }] of Object.entries(back.edit)) {
    if (blocks) writeBlocks(id, blocks);
    const keys = Object.keys(fields);
    if (keys.length) store.updatePage(id, fields, keys.some((k) => k !== "favorite"));
  }
  for (const [id, elements] of Object.entries(back.boards)) writeBoard(id, { ...pages[id].board, elements });
  for (const id of back.trash) store.trashPage(id);
  if (back.theme) settings.set({ theme: back.theme });
  return null;
}
const touchedBy = (snap: Snapshot) => [...snap.pages, ...snap.boards, ...snap.created].map((p) => p.id);

/**
 * Carry out an answer's changes. `unasked` is for Edit mode, where the person hasn't pressed Apply:
 * then some changes stop and wait for them (see needsApply), going by what the person has said. With
 * `waits` they all do, for that reason.
 */
async function apply(turnId: string, unasked?: { said: string[]; waits?: string }) {
  const found = findTurn(turnId);
  if (!found || applying.has(turnId)) return;
  const { chat, turn } = found;
  const chosen = (turn.changes ?? []).filter((_, i) => !turn.off?.includes(i));
  if (!chosen.length) return discard(turnId);

  const openId = chat.pageId;
  const gone = () => {
    const p = openId ? store.get().pages[openId] : null;
    if (!openId || (p && !p.deletedAt)) return false;
    patchTurn(chat.id, turnId, {
      status: "discarded",
      skipped: ["The page isn't there any more."],
    });
    return true;
  };
  if (gone()) return;
  const wait = (w: Waits | null) => patchTurn(chat.id, turnId, { waits: [unasked?.waits, w?.why].filter(Boolean).join(" "), ...(w?.loads ? { loads: w.loads } : {}) });

  applying.add(turnId);
  const snap: Snapshot = { pages: [], boards: [], created: [], trashed: [] };
  try {
    // Drawing a diagram can load things by itself, so that is asked before it's drawn.
    const drawing = unasked ? drawingNeedsApply(chosen) : null;
    if (drawing) return wait(drawing);
    const refs = turn.refs ?? { pages: {}, shapes: {} };
    const diagram = await drawDiagrams(chosen);
    const measure = chosen.some((c) => c.op === "update_shape" || c.op === "add_shape" || c.op === "connect") ? await (await import("@/features/whiteboard/tutorPaint")).realMeasure() : undefined;
    const before = await pagesNow([...(openId ? [openId] : []), ...Object.values(refs.pages).map((p) => p.id)]);
    // Nothing waits from here until it's all done, so nobody can type in between.
    if (gone()) return;
    const plan = planChanges(chosen, { pages: before, openId, refs, blocks: turn.ids ?? [], truncated: !!turn.truncated, uid: () => uid(), measure, diagram });
    const waits = unasked ? needsApply(plan, { openId, pages: before, said: unasked.said }) : null;
    if (waits || unasked?.waits) return wait(waits);

    carryOut(plan, before, snap);

    const editor = openId ? editorFor(openId) : null;
    // Put the cursor in what changed, so nothing else is left selected.
    if (editor && plan.focus) {
      try {
        editor.setTextCursorPosition(plan.focus, "end");
      } catch {
        /* a block without text (a flowchart): leave the cursor */
      }
    }
    if (plan.open && !store.get().pages[plan.open]?.deletedAt) store.navigate({ name: "page", id: plan.open });
    else if (!openId && plan.create[0]) store.navigate({ name: "page", id: plan.create[0].id });

    const changed = snap.pages.length || snap.boards.length || snap.created.length || snap.trashed.length || snap.theme;
    if (changed) snapshots.set(turnId, snap);
    patchTurn(chat.id, turnId, {
      status: "applied",
      done: plan.done,
      skipped: plan.skipped,
    });
    if (plan.focus && !plan.open) revealBlock(plan.focus);
    // The conversation went off screen with its page: keep Undo within reach.
    if (openId && snap.trashed.some((t) => t.id === openId)) toast(plan.done.at(-1) ?? "Done", { action: { label: "Undo", onClick: () => void undo(turnId) } });
  } catch (e) {
    console.error("[dovli] applying changes", e);
    // What was done before it failed goes back, so trying again doesn't do it twice.
    let left = true;
    try {
      for (const c of snap.created) c.after = structuredClone(store.get().pages[c.id]);
      left = putBack(snap, pagesOnScreen(touchedBy(snap))) !== null;
    } catch (again) {
      console.error("[dovli] putting changes back", again);
    }
    if (left) {
      snapshots.set(turnId, snap);
      patchTurn(chat.id, turnId, { status: "applied", done: [], skipped: ["Something went wrong part way, so only some of this was done. Undo takes it back."] });
    }
    toast(left ? "Only some of those changes could be made." : "Those changes couldn't be made, so nothing was changed. Please try again.", { tone: "danger" });
  } finally {
    applying.delete(turnId);
  }
}

function discard(turnId: string) {
  const found = findTurn(turnId);
  if (found) patchTurn(found.chat.id, turnId, { status: "discarded" });
}

/** Take back everything one answer changed: text, looks, moves, shapes, pages it made or trashed, the theme. */
async function undo(turnId: string) {
  const found = findTurn(turnId);
  const snap = snapshots.get(turnId);
  if (!found || !snap) return;
  const pages = await pagesNow(touchedBy(snap));
  if (snapshots.get(turnId) !== snap) return; // pressed twice: already taken back
  const conflict = putBack(snap, pages);
  // Undo puts things back as they were, so it would also lose what was written over them since.
  if (conflict !== null) {
    toast(`“${conflict}” has changed since, so Undo here would lose your newer edits. Use ⌘Z there instead.`);
    return;
  }
  snapshots.delete(turnId);
  patchTurn(found.chat.id, turnId, { status: "undone" });
}

export { describeChange };

/* ---------------------------------------------------------------- reviews */

/** Review the open page in the assistant panel. */
function startReview(focus: ReviewFocus = "full") {
  load();
  if (!openDoc()) return;
  assistant.toggle(true);
  set({ selection: null }, false);
  void send(REVIEWS[focus].ask, { review: focus });
}

/** The block of the open page that holds these words, to show where a finding is. */
function findQuote(quote: string): string | null {
  const page = openDoc();
  if (!page || !quote.trim()) return null;
  for (const { block } of flattenBlocks(currentBlocks(page))) {
    if (findLoose(blockToMarkdown(block).join("\n"), quote)) return block.id;
  }
  return null;
}

/** Keep a review at the top of the page as a note: the verdict, then each finding. */
function keepReviewNote(turnId: string) {
  const found = findTurn(turnId);
  const page = found?.chat.pageId ? store.get().pages[found.chat.pageId] : null;
  if (!found?.turn.review || !page) return;
  const { turn } = found;
  const r = turn.review!;
  const label = REVIEWS[r.focus]?.label ?? "Review";
  const one = (t: string) => t.replace(/\s+/g, " ").trim();
  const md = [
    `<callout tone="note" emoji="📝">**${label}${r.score ? ` · ${r.score}/10` : ""}:** ${one(turn.text)}</callout>`,
    ...r.findings.map((f) => `- [ ] **${one(f.title)}**${f.quote ? ` (“${one(f.quote).slice(0, 80)}”)` : ""}: ${one(f.why)}`),
  ].join("\n");
  const blocks = markdownToBlocks(md);
  const editor = editorFor(page.id);
  const first = editor?.document?.[0];
  if (editor && first) editor.insertBlocks(blocks, first.id, "before");
  else store.updatePage(page.id, { blocks: [...blocks, ...(page.blocks ?? [])] });
  const id = blocks[0]?.id;
  if (id) revealBlock(id);
}

/* ---------------------------------------------------------------- diagrams drawn as text */

const DISMISSED = "dovli.diagramHints.dismissed.v1";

export function dismissedDiagrams(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISSED) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function dismissDiagram(id: string) {
  try {
    const all = [...dismissedDiagrams(), id].slice(-300);
    localStorage.setItem(DISMISSED, JSON.stringify(all));
  } catch {
    /* private mode: it shows again next time */
  }
  window.dispatchEvent(new Event("dovli:diagram-hints"));
}

/**
 * Turn a diagram written as text into a real flowchart. Mermaid is drawn straight away (no AI); a
 * diagram made of arrows and lines goes to the assistant, which redraws it as Mermaid.
 */
function drawDiagram(d: TextDiagram): boolean {
  const page = openDoc();
  if (!page) return false;
  if (d.kind === "mermaid") {
    const editor = editorFor(page.id);
    const flow = { type: "flowchart", props: { scene: mermaidScene(d.code) } };
    if (editor?.getBlock(d.id)) editor.replaceBlocks([d.id], [flow]);
    else store.updatePage(page.id, { blocks: (page.blocks ?? []).map((b: any) => (b.id === d.id ? { ...flow, id: d.id, children: [] } : b)) });
    return true;
  }
  assistant.toggle(true);
  set({ selection: { pageId: page.id, text: d.code.slice(0, 4000), blockIds: [d.id] } }, false);
  void send("Turn this text diagram into a real flowchart and put it in place of the text version. Keep every step, label and branch.");
  return false;
}
