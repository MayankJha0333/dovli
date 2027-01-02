// Things the assistant does between a whiteboard and notes, on request: turn what's on a board
// into a note, put a board into a note, draw a note out on a new board. None of them needs an AI:
// they move what's already there. (The answers themselves come from lib/tutor.ts and lib/assistant.ts.)
//
// It also decides who answers what's typed on a board (boardRoute, askBoard): see there.

import { displayTitle, h2, p, previewLines, quote, subpage, type Page } from "@dovli/core";
import { assistant } from "./assistant";
import { store } from "./store";
import { tutor, type Lesson } from "./tutor";
import { getActiveEditor, ui } from "./ui";

/**
 * Where something typed on a board goes.
 *   note, attach   moving the board or its answer into a note: done straight away, no AI
 *   do             a request to change or manage something: the assistant (lib/assistant.ts)
 *   explain        anything else: the guide, who answers by drawing (lib/tutor.ts)
 */
export type BoardRoute = "note" | "attach" | "do" | "explain";

const POLITE = /^\W*((please|pls|now|ok|okay|then|also|and|hey|hi)\b[\s,]*|(can|could|would|will) you\b\s*(please\b\s*)?|i (want|need|would like|'d like) (you )?to\b\s*)*/;
// Opens with something to do. "Draw…" and "Show me…" aren't here: drawing an answer is the guide's work.
const DO = /^(rename|relabel|retitle|label|change|update|edit|modify|add|insert|delete|remove|erase|clear|connect|disconnect|link|join|move|put|re-?colou?r|colou?r|paint|highlight|make|turn|replace|set|swap|switch|fix|correct|star|unstar|favou?rite|bookmark|open|go to|trash|bin|redraw|rearrange|tidy|clean|organi[sz]e|simplify|translate|shorten|split|merge|create|save|use)\b/;
// "Make a flowchart of how login works" asks for an answer, drawn.
const DRAWN = /^(make|create)\s+(me\s+)?(an?\s+|the\s+)?([\w-]+\s+){0,2}(flow ?charts?|diagrams?|drawings?|charts?|mind ?maps?|pictures?|sketch(es)?|lessons?|explanations?)\b/;

export function boardRoute(text: string): BoardRoute {
  const t = text.toLowerCase().trim();
  const note = "(notes?|page|doc|document)\\b";
  // "Add this board to my meeting notes", not "add a Notes box to this board".
  if (new RegExp(`\\b(add|attach|put|link|connect|embed|insert)\\s+(this|it|(the |my )?(white)?board)\\b.*\\b(to|into|in|inside|on)\\b.*\\b${note}`).test(t)) return "attach";
  // "Save this as a note", not "make a page for my shopping".
  const it = "\\b(this|it|that|board|whiteboard|answer|lesson)\\b";
  if (new RegExp(`\\b(make|create|save|turn|write|convert|export|summari[sz]e)\\b(.*${it}.*\\b(as|into|to|in)\\b.*\\b${note}|.*\\b${note}.*\\b(of|from|about|with|for)\\b.*${it}| as an? ${note})`).test(t)) return "note";
  const ask = t.replace(POLITE, "");
  return DO.test(ask) && !DRAWN.test(ask) ? "do" : "explain";
}

/**
 * Ask on a board. The first words settle the clear cases, so a plain question goes straight to the
 * guide, and a plain request straight to the assistant, with one AI call each. No list of words can
 * settle the rest ("the Server should be called API", or Hindi), so whoever gets the message can say
 * it's for the other: that costs a second call only when the words misled. It is handed over once, so
 * it can't go round. `show` is told who answers, for windows where only one of them fits.
 */
export function askBoard(pageId: string, text: string, show: (who: "assistant" | "guide") => void = () => {}) {
  const guide = (onRequest?: () => void) => {
    show("guide");
    const { lesson } = tutor.get(pageId);
    if (lesson && lesson.index >= 0) tutor.doubt(pageId, text, onRequest);
    else tutor.start(pageId, text, onRequest);
  };
  const helper = (onExplain?: () => void) => {
    show("assistant");
    void assistant.send(text, { onExplain });
  };
  if (boardRoute(text) === "do") helper(() => guide());
  else guide(() => helper());
}

/** The question as the person would say it. "Draw this page" sends the page's text along; that part isn't shown. */
export function shownTopic(topic: string): string {
  const from = /^Explain “(.+?)” as a flowchart\. It says: /.exec(topic);
  return from ? `Draw “${from[1]}” on this whiteboard` : topic;
}

const titleOf = (label: string) => (label.includes(" · ") ? label.slice(label.indexOf(" · ") + 3) : label);

/** The answer on a board, written out as a note with the board itself at the end. */
export function boardToNote(board: Page, lesson: Lesson | null): Page {
  const blocks: any[] = [];
  if (lesson?.path.length) {
    blocks.push(p(`*Asked:* ${shownTopic(lesson.topic)}`));
    for (const part of lesson.path) {
      if (part.ask) blocks.push(quote(part.ask));
      else blocks.push(h2(titleOf(part.label)));
      blocks.push(p(part.say));
    }
  }
  blocks.push(subpage(board.id));
  const made = store.createPage({ parentId: board.parentId ?? null, kind: "doc", title: lesson?.plan.title ?? `Notes: ${displayTitle(board)}`, blocks });
  return made;
}

const hasBoard = (blocks: any[] | undefined, boardId: string): boolean => !!blocks?.some((b) => (b.type === "subpage" && b.props?.pageId === boardId) || hasBoard(b.children, boardId));

/** Ask which note, then put the board at the end of it. Resolves to that note, or null if nothing was picked. */
export async function attachBoard(board: Page): Promise<{ note: Page; already: boolean } | null> {
  const id = await ui.pickPage("Add this whiteboard to…", board.id);
  const note = id ? store.get().pages[id] : null;
  if (!note || note.kind !== "doc") return null;
  if (hasBoard(note.blocks, board.id)) return { note, already: true };
  store.updatePage(note.id, { blocks: [...(note.blocks ?? []), subpage(board.id)] });
  return { note, already: false };
}

const pending = new Map<string, string>();
/** A question waiting for a board that is still opening. */
export const takePending = (pageId: string) => {
  const topic = pending.get(pageId);
  pending.delete(pageId);
  return topic;
};

/**
 * Draw a note out: a new whiteboard inside the note, shown in it as a card, opened, with the
 * assistant asked to draw what the note says.
 */
export function drawNote(note: Page) {
  const board = store.createPage({ parentId: note.id, kind: "board", title: displayTitle(note) });
  const card = subpage(board.id);
  // The note is open in the editor: the card goes in through it, so it shows at once and saves once.
  const editor = getActiveEditor();
  const last = editor?.document?.[editor.document.length - 1];
  if (editor && last) editor.insertBlocks([card], last, "after");
  else store.updatePage(note.id, { blocks: [...(note.blocks ?? []), card] });
  const text = previewLines(note.blocks ?? [], 14)
    .map((l) => l.text)
    .filter(Boolean)
    .join(". ");
  pending.set(board.id, `Explain “${displayTitle(note)}” as a flowchart. It says: ${text}`.slice(0, 300));
  store.navigate({ name: "page", id: board.id });
  ui.set({ assistant: true });
}
