import { describe, expect, it } from "vitest";
import { readableOnWhite, tintOnWhite, toHex } from "./colors";

describe("picked colours", () => {
  it("are read however they're written, and colour names are left as names", () => {
    expect(toHex("#1A2B3C")).toBe("#1a2b3c");
    expect(toHex("#f80")).toBe("#ff8800");
    expect(toHex("rgb(26, 43, 60)")).toBe("#1a2b3c");
    expect(toHex("red")).toBeNull();
    expect(toHex("default")).toBeNull();
    expect(toHex(undefined)).toBeNull();
  });

  it("are darkened for white paper only when they'd be unreadable on it", () => {
    expect(readableOnWhite("#1a2b3c")).toBe("#1a2b3c");
    const darkened = readableOnWhite("#ffee88");
    expect(darkened).not.toBe("#ffee88");
    expect(parseInt(darkened.slice(1, 3), 16)).toBeLessThan(0x90);
  });

  it("make a pale wash for highlights", () => {
    expect(tintOnWhite("#000000", 0.25)).toBe("#bfbfbf");
  });
});
