import { describe, expect, it } from "vitest";
import { CLASSIC_STYLES, PAGE_STYLES, STYLE_FILTERS, findStyles } from "@dovli/theme";

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** color-mix(in srgb), as globals.css makes the quieter text colours. */
const mix = (a: number[], b: number[], share: number) => a.map((v, i) => v * share + b[i] * (1 - share));

describe("page styles", () => {
  it("have ids and names of their own", () => {
    expect(new Set(PAGE_STYLES.map((s) => s.id)).size).toBe(PAGE_STYLES.length);
    expect(new Set(PAGE_STYLES.map((s) => s.name)).size).toBe(PAGE_STYLES.length);
  });
  const added = PAGE_STYLES.filter((s) => !CLASSIC_STYLES.includes(s));
  it.each(PAGE_STYLES)("$name has body text that reaches 4.5:1", (s) => {
    expect(contrast(channels(s.ink), channels(s.paper))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(added)("$name has secondary text and links that reach 4.5:1", (s) => {
    const [paper, ink] = [channels(s.paper), channels(s.ink)];
    expect(contrast(mix(ink, paper, 0.66), paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(channels(s.accent), paper)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(PAGE_STYLES)("$name says it is dark when its paper is", (s) => {
    expect(!!s.dark).toBe(luminance(channels(s.paper)) < 0.18);
  });
});

describe("finding a style", () => {
  it("searches names and tags", () => {
    expect(findStyles("  Gingham ").map((s) => s.id)).toEqual(["recipe"]);
    expect(findStyles("")).toHaveLength(PAGE_STYLES.length);
  });
  it("narrows to a group, and search works inside it", () => {
    expect(findStyles("", "dark").every((s) => s.dark)).toBe(true);
    expect(findStyles("gingham", "work")).toEqual([]);
  });
  it("leaves no style out of every group and no group empty", () => {
    const grouped = STYLE_FILTERS.filter((f) => f.id !== "all" && f.id !== "dark").flatMap((f) => findStyles("", f.id));
    expect(grouped).toHaveLength(PAGE_STYLES.length);
    for (const f of STYLE_FILTERS) expect(findStyles("", f.id).length, f.label).toBeGreaterThan(0);
  });
});
