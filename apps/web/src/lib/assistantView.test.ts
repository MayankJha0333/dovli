import { describe, expect, it } from "vitest";
import { blockWords, byDay, changedWords, pageFacts } from "./assistantView";

const text = (t: string) => [{ type: "text", text: t, styles: {} }];
const page: any = {
  blocks: [
    { id: "h", type: "heading", content: text("Launch week") },
    { id: "a", type: "checkListItem", props: { checked: false }, content: text("Write the post"), children: [{ id: "c", type: "paragraph", content: text("by Friday") }] },
    { id: "b", type: "checkListItem", props: { checked: true }, content: text("Design review") },
  ],
};
const joined = (parts: { text: string; changed: boolean }[]) => parts.map((p) => (p.changed ? `[${p.text}]` : p.text)).join("");

describe("pageFacts", () => {
  it("counts words, open to-dos and headings", () => {
    expect(pageFacts(page)).toBe("9 words · 1 open to-do · 1 heading");
  });
  it("says nothing about an empty page", () => {
    expect(pageFacts({ blocks: [{ type: "paragraph", content: [] }] } as any)).toBe("");
  });
});

describe("blockWords", () => {
  it("reads a block and what is inside it", () => {
    expect(blockWords(page.blocks, "a")).toBe("Write the post · by Friday");
    expect(blockWords(page.blocks, "missing")).toBe("");
  });
});

describe("changedWords", () => {
  it("marks only what differs", () => {
    const d = changedWords("Turn on for 10% of teams", "Turn the flag on for 10% of teams");
    expect(joined(d.after)).toBe("Turn [the flag ]on for 10% of teams");
    expect(joined(d.before)).toBe("Turn on for 10% of teams");
  });
  it("marks what was taken out", () => {
    expect(joined(changedWords("a very long day", "a day").before)).toBe("a [very long ]day");
  });
  it("marks everything when nothing is shared", () => {
    expect(joined(changedWords("old", "new").after)).toBe("[new]");
  });
});

describe("byDay", () => {
  it("groups by calendar day and drops empty groups", () => {
    const now = new Date(2026, 5, 10, 9).getTime();
    const at = (d: number, h: number) => ({ updatedAt: new Date(2026, 5, d, h).getTime() });
    expect(byDay([at(10, 1), at(9, 23), at(2, 12)], now).map((g) => [g.label, g.chats.length])).toEqual([["Today", 1], ["Yesterday", 1], ["Earlier", 1]]);
    expect(byDay([at(2, 12)], now).map((g) => g.label)).toEqual(["Earlier"]);
  });
});
