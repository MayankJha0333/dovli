import { describe, expect, it } from "vitest";
import { moveItem } from "./order";
import { DEFAULT_SIDEBAR, isDefaultSidebar, layoutSidebar, resolveSidebar, setSectionShown } from "./sidebarSections";

const ids = (list: readonly { id: string }[]) => list.map((s) => s.id);
const ALL = ["new-page", "search", "home", "templates", "favourites", "shared", "pages", "tags", "trash"];

describe("sidebar order", () => {
  it("is today's sidebar for someone who never changed it", () => {
    const list = resolveSidebar(undefined);
    expect(ids(list)).toEqual(ALL);
    expect(list.every((s) => s.shown)).toBe(true);
    expect(layoutSidebar(list)).toEqual({ top: ["new-page", "search", "home", "templates"], rest: [["favourites"], ["shared"], ["pages"], ["tags"], ["trash"]] });
  });

  it("keeps a saved order and what was hidden", () => {
    const moved = setSectionShown(moveItem(DEFAULT_SIDEBAR, ALL.indexOf("pages"), 2), "tags", false);
    const back = resolveSidebar(JSON.parse(JSON.stringify(moved)));
    expect(ids(back).slice(0, 4)).toEqual(["new-page", "search", "pages", "home"]);
    expect(layoutSidebar(back)).toEqual({ top: ["new-page", "search"], rest: [["pages"], ["home", "templates"], ["favourites"], ["shared"], ["trash"]] });
  });

  it("never hides the way to make a page or to search", () => {
    expect(setSectionShown(DEFAULT_SIDEBAR, "new-page", false)[0].shown).toBe(true);
    expect(resolveSidebar([{ id: "search", shown: false }]).find((s) => s.id === "search")?.shown).toBe(true);
  });

  it("survives a damaged or older saved list", () => {
    expect(ids(resolveSidebar("nonsense"))).toEqual(ALL);
    const saved = [{ id: "trash", shown: true }, { id: "gone-section", shown: true }, { id: "trash", shown: false }, null, { id: "pages", shown: false }];
    const list = resolveSidebar(saved);
    expect(ids(list).sort()).toEqual([...ALL].sort());
    expect(list.find((s) => s.id === "trash")?.shown).toBe(true);
    expect(list.find((s) => s.id === "pages")?.shown).toBe(false);
    // A section missing from the saved list sits after its usual neighbour.
    expect(ids(list)[ids(list).indexOf("pages") + 1]).toBe("tags");
  });

  it("knows when nothing differs from new", () => {
    expect(isDefaultSidebar(DEFAULT_SIDEBAR)).toBe(true);
    expect(isDefaultSidebar(setSectionShown(DEFAULT_SIDEBAR, "trash", false))).toBe(false);
    expect(isDefaultSidebar(moveItem(DEFAULT_SIDEBAR, 0, 1))).toBe(false);
  });

  it("stops moves at either end", () => {
    expect(moveItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 0, 9)).toEqual(["b", "c", "a"]);
  });
});
