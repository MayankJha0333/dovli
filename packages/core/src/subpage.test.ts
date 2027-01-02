import { describe, expect, it } from "vitest";
import { blocksToMarkdown, markdownToBlocks } from "./markdown";
import { cardGroup } from "./references";

const card = (layout?: string) => ({ id: "b", type: "subpage", props: { pageId: "p1", ...(layout ? { layout } : {}) }, children: [] });

describe("a sub-page card's size in Markdown", () => {
  it("is written only when it isn't the everyday card", () => {
    expect(blocksToMarkdown([card()])).toBe('<page id="p1"/>');
    expect(blocksToMarkdown([card("card")])).toBe('<page id="p1"/>');
    expect(blocksToMarkdown([card("row")])).toBe('<page id="p1" layout="row"/>');
  });

  it("survives a page being rewritten from its Markdown", () => {
    const [block] = markdownToBlocks(blocksToMarkdown([card("preview")]));
    expect(block.props).toEqual({ pageId: "p1", layout: "preview" });
  });

  it("ignores a size it doesn't know", () => {
    expect(markdownToBlocks('<page id="p1" layout="huge"/>')[0].props).toEqual({ pageId: "p1" });
  });
});

describe("a sub-page card's style in Markdown", () => {
  const styled = { id: "b", type: "subpage", props: { pageId: "p1", layout: "square", fill: "g:dusk" }, children: [] };

  it("survives a page being rewritten from its Markdown", () => {
    const md = blocksToMarkdown([styled]);
    expect(md).toBe('<page id="p1" layout="square" fill="g:dusk"/>');
    expect(markdownToBlocks(md)[0].props).toEqual({ pageId: "p1", layout: "square", fill: "g:dusk" });
  });

  it("keeps every size that sits side by side", () => {
    for (const layout of ["small", "square", "regular"]) expect(markdownToBlocks(blocksToMarkdown([card(layout)]))[0].props.layout).toBe(layout);
  });

  it("is left out for a plain card and for a fill it doesn't know", () => {
    expect(blocksToMarkdown([{ ...styled, props: { pageId: "p1", fill: "default" } }])).toBe('<page id="p1"/>');
    expect(blocksToMarkdown([{ ...styled, props: { pageId: "p1", fill: "glitter" } }])).toBe('<page id="p1"/>');
    expect(markdownToBlocks('<page id="p1" fill="url(https://x.example)"/>')[0].props).toEqual({ pageId: "p1" });
  });
});

describe("the group a card is styled with", () => {
  const page = (id: string) => ({ id, type: "subpage", props: { pageId: id }, children: [] as any[] });
  const text = (id: string, children: any[] = []) => ({ id, type: "paragraph", props: {}, children });

  it("is the cards next to it, stopping at anything else", () => {
    const blocks = [page("a"), text("t"), page("b"), page("c"), text("u"), page("d")];
    expect(cardGroup(blocks, "c")).toEqual(["b", "c"]);
    expect(cardGroup(blocks, "a")).toEqual(["a"]);
  });

  it("is found inside another block", () => {
    expect(cardGroup([text("t", [page("a"), page("b")]), page("c")], "b")).toEqual(["a", "b"]);
  });

  it("is empty for a block that isn't a card", () => {
    expect(cardGroup([page("a"), text("t")], "t")).toEqual([]);
    expect(cardGroup([page("a")], "gone")).toEqual([]);
  });
});
