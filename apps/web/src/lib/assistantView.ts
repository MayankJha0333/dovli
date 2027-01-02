// What the assistant's panel shows, worked out from data it already has: a few facts about the open
// page, the words a change takes out and puts in, and history grouped by day. No AI, no I/O.

import { inlineText, type Page } from "@dovli/core";

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function walk(blocks: any[] | undefined, visit: (b: any) => void) {
  for (const b of blocks ?? []) {
    visit(b);
    walk(b.children, visit);
  }
}

/** The text of one block of a page (and what's inside it), or "" when it has none. */
export function blockWords(blocks: any[] | undefined, id: string): string {
  let found: any;
  walk(blocks, (b) => {
    if (b.id === id) found = b;
  });
  if (!found) return "";
  const out: string[] = [];
  walk([found], (b) => {
    const t = Array.isArray(b.content) ? inlineText(b.content).trim() : "";
    if (t) out.push(t);
  });
  return out.join(" · ");
}

/** "29 words · 4 open to-dos · 2 headings": what's on the page, leaving out what it hasn't got. */
export function pageFacts(page: Page): string {
  let words = 0;
  let todos = 0;
  let headings = 0;
  walk(page.blocks, (b) => {
    if (Array.isArray(b.content)) words += inlineText(b.content).split(/\s+/).filter(Boolean).length;
    if (b.type === "checkListItem" && !b.props?.checked) todos++;
    if (b.type === "heading") headings++;
  });
  return [words && plural(words, "word"), todos && plural(todos, "open to-do"), headings && plural(headings, "heading")].filter(Boolean).join(" · ");
}

export interface Part {
  text: string;
  /** This stretch is only on this side: taken out of the old words, or put into the new ones. */
  changed: boolean;
}

/** The old and new words, each split into what the two share and what differs in the middle. */
export function changedWords(before: string, after: string): { before: Part[]; after: Part[] } {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const parts = (w: string[]): Part[] =>
    [
      { text: w.slice(0, head).join(""), changed: false },
      { text: w.slice(head, w.length - tail).join(""), changed: true },
      { text: w.slice(w.length - tail).join(""), changed: false },
    ].filter((p) => p.text);
  return { before: parts(a), after: parts(b) };
}

/** Conversations under "Today", "Yesterday" and "Earlier", keeping their order and leaving out empty groups. */
export function byDay<T extends { updatedAt: number }>(chats: T[], now = Date.now()): { label: string; chats: T[] }[] {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const today = midnight.getTime();
  midnight.setDate(midnight.getDate() - 1);
  const yesterday = midnight.getTime();
  const groups = [
    { label: "Today", chats: chats.filter((c) => c.updatedAt >= today) },
    { label: "Yesterday", chats: chats.filter((c) => c.updatedAt >= yesterday && c.updatedAt < today) },
    { label: "Earlier", chats: chats.filter((c) => c.updatedAt < yesterday) },
  ];
  return groups.filter((g) => g.chats.length);
}
