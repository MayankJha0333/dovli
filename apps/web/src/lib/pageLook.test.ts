import { describe, expect, it } from "vitest";
import { FONT_IDS } from "../../../../packages/editor/src/blocks/textStyles";
import { PAGE_FONTS, resolveLook, type PageFontId } from "@dovli/theme";

describe("page fonts", () => {
  it("offers the same faces for a whole page as for a run of text", () => {
    expect(Object.keys(PAGE_FONTS).sort()).toEqual([...FONT_IDS].sort());
  });
  it("dresses a page saved with one of the first four fonts as it always did", () => {
    const before: [PageFontId, string, string, string][] = [
      ["system", "var(--d-doc-sans)", "700", "1"],
      ["serif", "var(--d-doc-serif)", "700", "1.04"],
      ["mono", "var(--d-doc-mono)", "600", "0.92"],
      ["round", "var(--d-doc-rounded)", "700", "1"],
    ];
    for (const [font, family, weight, scale] of before)
      expect(resolveLook(undefined, { font }).vars).toEqual({ "--page-font": family, "--title-font": family, "--title-style": "normal", "--title-weight": weight, "--page-scale": scale });
  });
  it("keeps body text in the system face under a face that only suits titles", () => {
    const vars = resolveLook("paper", { font: "condensed" }).vars;
    expect(vars["--title-font"]).toBe("var(--d-doc-condensed)");
    expect(vars["--page-font"]).toBe("var(--d-doc-sans)");
  });
  it("ignores a font this version doesn't know", () => {
    expect(resolveLook(undefined, { font: "comic" as PageFontId }).vars).toEqual({});
  });
});
