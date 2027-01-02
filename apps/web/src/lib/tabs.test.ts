import { describe, expect, it } from "vitest";
import type { Route } from "@dovli/core";
import { activeRoute, addTab, closeTab, dropTabs, moveTab, navigateTab, oneTab, restoreTabs, selectTab, showEntry, stepTab, type Tabs } from "./tabs";

const home: Route = { name: "home" };
const page = (id: string): Route => ({ name: "page", id });
const three = (): Tabs => addTab(addTab(oneTab("a", page("1")), "b", page("2")), "c", home);
const order = (t: Tabs) => t.list.map((x) => x.id).join("");

describe("tabs", () => {
  it("opens in front, or behind without moving", () => {
    const front = addTab(oneTab("a", home), "b", page("1"));
    expect(activeRoute(front)).toEqual(page("1"));
    const behind = addTab(oneTab("a", home), "b", page("1"), { background: true });
    expect(activeRoute(behind)).toEqual(home);
    expect(order(behind)).toBe("ab");
  });

  it("navigates only the tab in front, so the same page can be open twice", () => {
    const t = navigateTab(three(), page("1"));
    expect(t.list.map((x) => x.route)).toEqual([page("1"), page("2"), page("1")]);
  });

  it("closing the front tab brings forward the right neighbour, else the left", () => {
    expect(closeTab(selectTab(three(), "b"), "b").active).toBe("c");
    expect(closeTab(three(), "c").active).toBe("b");
    expect(closeTab(three(), "a").active).toBe("c");
    expect(closeTab(oneTab("a", home), "a")).toEqual(oneTab("a", home));
  });

  it("steps round the ends and reorders", () => {
    expect(stepTab(three(), 1).active).toBe("a");
    expect(stepTab(selectTab(three(), "a"), -1).active).toBe("c");
    expect(order(moveTab(three(), 2, 0))).toBe("cab");
    expect(moveTab(three(), 0, 2).active).toBe("c");
  });

  it("Back returns to the tab the screen was seen in, or uses the front one if it has closed", () => {
    const back = showEntry(three(), page("9"), "a");
    expect(back.active).toBe("a");
    expect(activeRoute(back)).toEqual(page("9"));
    const closed = showEntry(three(), page("9"), "gone");
    expect(closed.active).toBe("c");
    expect(activeRoute(closed)).toEqual(page("9"));
  });

  it("closes tabs behind whose page went, and moves the front one to the fallback", () => {
    const t = selectTab(addTab(three(), "d", page("2")), "b");
    const after = dropTabs(t, (r) => r.name === "page" && r.id === "2", page("parent"));
    expect(order(after)).toBe("abc");
    expect(activeRoute(after)).toEqual(page("parent"));
    expect(dropTabs(t, () => false, home)).toBe(t);
  });
});

describe("tabs after a reload", () => {
  const saved = { list: three().list, active: "b" };
  const restore = (s: unknown, address: Route | null, tab?: string, exists = (_: string) => true) =>
    restoreTabs(JSON.parse(JSON.stringify(s)), { exists, address, tab, newId: () => "new" });

  it("come back with the same one in front", () => {
    expect(restore(saved, null)).toEqual(saved);
    expect(restore(saved, page("2"))).toEqual(saved);
  });

  it("follow the address: to a tab already showing it, else in the front tab", () => {
    expect(restore(saved, page("1")).active).toBe("a");
    const elsewhere = restore(saved, page("7"));
    expect(elsewhere.active).toBe("b");
    expect(activeRoute(elsewhere)).toEqual(page("7"));
    // Two tabs on one page: the history entry says which was in front.
    expect(restore(addTab(three(), "d", page("1")), page("1"), "d").active).toBe("d");
  });

  it("leave out pages that are gone, and fall back to a single tab on the address", () => {
    expect(order(restore(saved, null, undefined, (id) => id !== "2"))).toBe("ac");
    // Only Home is left: one tab, as if there had never been more.
    expect(restore(saved, page("5"), undefined, () => false)).toEqual(oneTab("new", page("5")));
    expect(restore(null, page("5"))).toEqual(oneTab("new", page("5")));
    expect(restore({ list: [{ id: "x", route: { name: "nowhere" } }, 4] }, null)).toEqual(oneTab("new", home));
  });
});
