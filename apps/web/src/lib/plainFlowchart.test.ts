import { describe, expect, it } from "vitest";
import { plainFlowchart } from "./plainFlowchart";

const flow = (...lines: string[]) => plainFlowchart(["flowchart TD", ...lines].join("\n"));

describe("words that mean something at the start of a Mermaid line", () => {
  const WORDS = ["Click Save", "Import data", "Upload image", "Style guide", "Class A", "Enter URL", "click here", "style guide", "class a", "import csv", "href", "linkStyle", "classDef", "the image src"];
  it.each(WORDS)("are fine in a label: %s", (w) => {
    for (const line of [`A["${w}"] --> B`, `A[${w}] --> B`, `A{${w}} --> B`, `A([${w}]) --> B`, `A -->|${w}| B`, `A -->|"${w}"| B`, `A -- ${w} --> B`, `A == ${w} ==> B`, `A -. ${w} .-> B`]) expect([line, flow(line)]).toEqual([line, true]);
    expect(flow(`subgraph ${w}`, "A --> B", "end")).toBe(true);
    expect(flow(`subgraph one ["${w}"]`, "A --> B", "end")).toBe(true);
  });
  const STATEMENTS = ["style A fill:red", "classDef hot fill:red", "class A hot", "click A call x()", "href A", "linkStyle 0 stroke:red", "import x", "click --> B", "style-a --> B"];
  it.each(STATEMENTS)("aren't at the start of a statement: %s", (s) => {
    for (const line of [s, `  ${s}`, `\t${s}`]) expect(flow("A --> B", line)).toBe(false);
    for (const at of ["subgraph x;", "subgraph x; ", "subgraph x;\t", "subgraph x ;;  "]) expect(flow(`${at}${s}`, "A --> B", "end")).toBe(false);
  });
  it.each([
    'A --> B\n accDescr{"} style A fill:red; accDescr{"}',
    'A --> B\n accDescr{"} classDef default fill:red; accDescr{"}',
    'A --> B\n accDescr{"} linkStyle 0 stroke:red; accDescr{"}',
    'A --> B\n accDescr{"} click A href "}\nx["; accDescr: "]',
    'A["x |]; subgraph g; end style A fill:red; accDescr: "] == "|" ==> B',
  ])("aren't behind a description, which ends where Mermaid says and not where its quotes do: %s", (code) => {
    expect(flow(...code.split("\n"))).toBe(false);
    // Nor in any other spelling, or as a box that something points at.
    for (const word of ["accDescr", "accTitle", "ACCDESCR", "acctitle", "AccTitle"]) for (const line of [`${word} --> B`, `A --> ${word}`, `A --> ${word}["x"]`, `A & ${word}{x} --> B`, `subgraph ${word}`]) expect([line, flow(line)]).toEqual([line, false]);
  });
  it("aren't after the end of a box or a group, even in a label", () => {
    for (const line of ['A["} style B fill:red"]', 'A["x end style B fill:red"]', 'A["1end click B"]', 'A["}click B"]']) expect([line, flow(line)]).toEqual([line, false]);
    for (const line of ['A["Weekend style guide"]', "A[The end] --> B[Class A]", 'A["{x} then click"]']) expect([line, flow(line)]).toEqual([line, true]);
  });
  it("aren't in the same diagram with its labels quoted, which is what gets drawn when Mermaid refuses it", () => {
    expect(flow("Z[a (b)]", 'A["x |]; B["y"] == "|" ==> C')).toBe(false);
  });
  it("aren't in a group's name that goes on past a semicolon", () => {
    for (const line of ["subgraph x; end style A fill:red", "subgraph x; end end linkStyle 0 stroke:red", "subgraph x; y"]) expect(flow(line, "A --> B", "end")).toBe(false);
    expect(flow('subgraph "Questions; answers"', "Click[Click Save] --> classify[Classify]", "end")).toBe(true);
  });
  it.each(["a<b", "a>b", "a@b", "a\\b", "a`b", "a %% b", "//a.example", "https://a.example", "https:/\t/a.example", "a&lt;b", "a#lt;b", "a&#60;b", "a#60;b", "a&#x3c;b", "$$x$$", "fa:fa-car Go"])("leaves the signs that can load something banned in a label: %s", (w) => {
    expect(flow(`A["${w}"] --> B`)).toBe(false);
    expect(flow(`A -->|${w}| B`)).toBe(false);
  });
});

describe("a diagram made to be slow to read", () => {
  // Each fills a line with what could be read in more than one way, and then doesn't end as it should.
  const worst: Record<string, (n: number) => string> = {
    "spaces after subgraph": (n) => `subgraph ${" ".repeat(n)}[`,
    "words after subgraph": (n) => `subgraph ${"a ".repeat(n / 2)}<`,
    "a name after subgraph": (n) => `subgraph ${"a-".repeat(n / 2)}<`,
    "brackets in a group's name": (n) => `subgraph a [${"(a)".repeat(n / 3)}<`,
    "spaces in a label": (n) => `A[${" ".repeat(n)}<`,
    "brackets in a label": (n) => `A[${"(x)".repeat(n / 3)}<`,
    "opening brackets": (n) => `A[${"(".repeat(n)}`,
    "quotes in a label": (n) => `A["${'" '.repeat(n / 2)}`,
    "boxes that don't close": (n) => "A(".repeat(n / 2),
    "dashes": (n) => `A ${"-".repeat(n)}`,
    "dashes and spaces": (n) => `A --${"- ".repeat(n / 2)}<`,
    "words on an arrow": (n) => `A -- ${"x - ".repeat(n / 4)}<`,
    "equals signs": (n) => `A ==${"= ".repeat(n / 2)}<`,
    "dots": (n) => `A -.${".".repeat(n)}<`,
    "dots and words": (n) => `A -.${".x".repeat(n / 2)}<`,
    "words between bars": (n) => `A -->|${"x ".repeat(n / 2)}<`,
    "many boxes": (n) => `${"A & ".repeat(n / 4)}<`,
    "a direction": (n) => `direction${" ".repeat(n)}<`,
  };
  const ms = (run: () => void) => Math.min(...[1, 2, 3].map(() => {
    const began = performance.now();
    run();
    return performance.now() - began;
  }));
  it.each(Object.keys(worst))("is answered at once: %s", (name) => {
    const line = worst[name](480);
    expect(line.length).toBeLessThanOrEqual(500);
    expect(flow(line)).toBe(false);
    expect(ms(() => flow(line))).toBeLessThan(5);
    // As many of them as an answer can hold.
    expect(ms(() => flow(...Array.from({ length: 40 }, () => "A --> B"), line))).toBeLessThan(10);
  });
  it("is answered at once when it has very many lines, and is still read", () => {
    const gap = "\n".repeat(20_000);
    for (const between of [gap, "\r\n".repeat(20_000), " \t\n".repeat(20_000)]) {
      expect(ms(() => flow(`A --> B${between}B --> C`))).toBeLessThan(40);
      expect(flow(`A --> B${between}B --> C`)).toBe(true);
      for (const s of ["style A fill:red", "\tclick A call x()"]) expect(flow(`A --> B${between}${s}`)).toBe(false);
      for (const at of ["subgraph x;", 'A["}', "subgraph x\nend"]) expect(flow(`${at}${between}style A fill:red`)).toBe(false);
    }
  });
  it("isn't read at all when a line is very long", () => {
    expect(flow(`A["${"x".repeat(480)}"] --> B`)).toBe(true);
    expect(flow(`A["${"x".repeat(500)}"] --> B`)).toBe(false);
    expect(ms(() => flow(`subgraph ${" ".repeat(19_000)}[`))).toBeLessThan(5);
  });
});
