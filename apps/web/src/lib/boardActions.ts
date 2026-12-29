// Things the assistant does between a whiteboard and notes, on request: turn what's on a board
// into a note, put a board into a note, draw a note out on a new board. None of them needs an AI:
// they move what's already there. (The answers themselves come from lib/tutor.ts and lib/assistant.ts.)

import { displayTitle, h2, p, previewLines, quote, subpage, type Page } from "@dovli/core";
import { store } from "./store";
import type { Lesson } from "./tutor";
import { getActiveEditor, ui } from "./ui";

/** What a typed request on a board is asking for, when it isn't something to draw. */
export type BoardIntent = "note" | "attach";

export function boardIntent(text: string): BoardIntent | null {
  const t = text.toLowerCase();
  const page = /\b(notes?|page|doc|document)\b/;
  if (/\b(add|attach|put|link|connect|embed|insert)\b/.test(t) && page.test(t) && /\b(board|whiteboard|this|it)\b/.test(t)) return "attach";
  if (/\b(make|create|save|turn|write|convert|export|summari[sz]e)\b/.test(t) && page.test(t)) return "note";
  return null;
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
