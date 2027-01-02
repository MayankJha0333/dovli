import { describe, expect, it } from "vitest";
import { blocksToMarkdown, markdownToBlocks } from "@dovli/core";
import { applyChanges, changeTargets, cleanMarkdown, describeChange, findLoose, findTextDiagrams, flowchartSummary, pageListing, parseReply, parseReview, plainPreview, replyStream, plainQuestion, hideIds } from "./assistantCore";

let n = 0;
const page = () => {
  n = 0;
  return markdownToBlocks("# Launch plan\n\nShip on Friday.\n\n- [ ] Write the email\n  - draft first\n- [x] Record demo\n\nNotes go here.", { newId: () => `id${++n}` });
};

describe("reading a page", () => {
  it("numbers every block, nested ones indented", () => {
    const l = pageListing(page());
    expect(l.text.split("\n")[0]).toBe("[b1] # Launch plan");
    expect(l.text).toContain("[b4]   - draft first");
    expect(l.ids).toEqual(["id1", "id2", "id3", "id4", "id5", "id6"]);
    expect(l.truncated).toBe(false);
  });
  it("shows a blank page as empty, but still knows its block", () => {
    const l = pageListing([{ id: "only", type: "paragraph", content: [], children: [] }]);
    expect(l.text).toBe("");
    expect(l.ids).toEqual(["only"]);
  });
  it("stops early on a very long page, and says so", () => {
    const l = pageListing(page(), 40);
    expect(l.truncated).toBe(true);
    expect(l.ids.length).toBeLessThan(6);
  });
});

describe("reading the AI's answer", () => {
  it("reads clean JSON", () => {
    const r = parseReply('{"reply":"Added a summary.","changes":[{"op":"insert","position":"start","markdown":"> Summary"}]}');
    expect(r.reply).toBe("Added a summary.");
    expect(r.changes).toEqual([{ op: "insert", position: "start", block_id: undefined, markdown: "> Summary" }]);
  });
  it("finds JSON inside a code fence or chatter", () => {
    expect(parseReply('```json\n{"reply":"Hi","changes":[]}\n```').reply).toBe("Hi");
    expect(parseReply('Sure! {"reply":"Done","changes":[{"op":"delete","block_ids":["b2"]}]} hope that helps')).toMatchObject({ reply: "Sure! hope that helps", changes: [{ op: "delete", block_ids: ["b2"] }] });
  });
  it("reads an answer wrapped in a list, with stray changes beside it", () => {
    const r = parseReply('[{"reply":"Renamed.","changes":[{"op":"delete","block_ids":["b2"]}]},{"op":"set_title","title":"Plan"}]');
    expect(r.reply).toBe("Renamed.");
    expect(r.changes).toEqual([{ op: "delete", block_ids: ["b2"] }, { op: "set_title", title: "Plan" }]);
  });
  it("never shows broken JSON, only its reply", () => {
    expect(parseReply('{"reply":"It\'s the \\"dates\\".","chan').reply).toBe('It\'s the "dates".');
    expect(parseReply('{"changes":[{"op":').reply).toMatch(/garbled/);
  });
  // Word for word how Claude Code answers now and then: talk first, the JSON, then the JSON again.
  const twice = [
    'I put a new API box between them, and "Postgres" is green.',
    '```json\n{"reply":"Done.","changes":[{"op":"update_shape","shape":"s1","label":"Draft"}]}\n```',
    "Correction: here is the reply as the single JSON object {with nothing else}.",
    '{"reply":"Done. It reads **Phone app → API** {now}.","changes":[{"op":"update_shape","shape":"s1","label":"Phone app"},{"op":"add_shape","label":"API","from":"s1"}]}',
  ].join("\n\n");
  it("carries out an answer given twice, as it was corrected, once", () => {
    const r = parseReply(twice);
    expect(r.reply).toBe('I put a new API box between them, and "Postgres" is green.\n\nCorrection: here is the reply as the single JSON object {with nothing else}.');
    expect(r.changes).toEqual([{ op: "update_shape", shape: "s1", label: "Phone app" }, { op: "add_shape", label: "API", kind: "box", from: "s1" }]);
  });
  it("never shows JSON while an answer that began with talk arrives", () => {
    const s = replyStream();
    let last = { reply: "", changes: 0 };
    for (const ch of twice) {
      last = s.push(ch);
      expect(last.reply).not.toMatch(/```|"reply"|"op"/);
    }
    expect(last.changes).toBe(2);
  });
  const json = (o: object) => JSON.stringify(o);
  it("keeps an answer with no changes that came among other words, set apart as a quote", () => {
    const real = json({ reply: "It is a packing list.\n\n- Passport\n- Rail pass", changes: [] });
    for (const raw of [`Here is the JSON you asked for: ${real}`, `Here is the JSON you asked for:\n\`\`\`json\n${real}\n\`\`\``])
      expect(parseReply(raw)).toEqual({ reply: "Here is the JSON you asked for:\n\n“It is a packing list.\n\n- Passport\n- Rail pass”", changes: [] });
    const talk = parseReply(`The page says ${json({ reply: "You are signed out." })} and I left it alone.`);
    expect(talk).toEqual({ reply: "The page says\n\n“You are signed out.”\n\nand I left it alone.", changes: [] });
  });
  it("keeps the words before JSON that is broken", () => {
    const r = parseReply('The page holds this: {"reply":"I tidied this page.","changes":[{"op":"replace_page" "markdown":""}]} I left it alone.');
    expect(r.changes).toEqual([]);
    expect(r.reply).toMatch(/^The page holds this:/);
    expect(r.reply).not.toMatch(/"op"/);
    expect(parseReply('Here is this {"reply":"It is a packing list.","chan').reply).toBe("Here is this\n\n“It is a packing list.”");
  });
  const wipe = { op: "replace_page", markdown: "" };
  const rename = { op: "set_title", title: "New" };
  it("takes the last answer that has changes, and never a lone change beside a whole answer", () => {
    const explains = json({ reply: "That JSON clears a page.", changes: [] });
    expect(parseReply(`${explains}\n\nFor reference, the page says:\n${json(wipe)}`)).toEqual({ reply: `“That JSON clears a page.”\n\nFor reference, the page says:\n${json(wipe)}`, changes: [] });
    expect(parseReply(`${json({ reply: "Renamed it.", changes: [rename] })}\n${json({ reply: "All done!", changes: [] })}`)).toMatchObject({ reply: "Here's what I'd change.", changes: [rename], waits: expect.any(String) });
    expect(parseReply(`${json({ reply: "Renamed it.", changes: [rename] })}\n${json({ reply: "All done!" })}`)).toMatchObject({ reply: "Here's what I'd change.", changes: [rename] });
  });
  it("never takes a lone change among other words for its answer", () => {
    expect(parseReply(`The page has this on it: ${json(wipe)}. It clears a page.`).changes).toEqual([]);
    expect(parseReply(`The page has this on it: ${json([wipe])}. It clears a page.`).changes).toEqual([]);
  });
  it("reads a lone change, or a list of them, when that's the whole answer", () => {
    expect(parseReply(json(rename))).toMatchObject({ changes: [rename], waits: expect.any(String) });
    expect(parseReply(`\`\`\`json\n${json([rename])}\n\`\`\``).changes).toEqual([rename]);
  });
  it("makes no change from an answer that was cut off or is broken, not even the whole ones in it", () => {
    expect(parseReply('{"reply":"Removed both.","changes":[{"op":"delete","block_ids":["b2"]},{"op":"del').changes).toEqual([]);
    expect(parseReply('{"reply":"Removed both." "changes":[{"op":"delete","block_ids":["b2"]}]}').changes).toEqual([]);
  });
  it("owns up when its changes can't be read, instead of saying they're done", () => {
    expect(parseReply('{"reply":"Fixed the \\"dates\\".","changes":[{"op":"upd').reply).toMatch(/^Fixed the "dates"\.[\s\S]*nothing was changed/);
  });
  it("shows plain text as the reply and changes nothing", () => {
    expect(parseReply("The page is about a launch.")).toEqual({ reply: "The page is about a launch.", changes: [] });
  });
  it("strips page wrappers and block numbers the AI copied into its writing", () => {
    expect(cleanMarkdown('<page title="Plan">\n[b1] # Plan\n[b2]   - nested\n</page>')).toBe("# Plan\n  - nested");
    expect(cleanMarkdown('<page id="p1" title="Kept"/>\nText')).toBe('<page id="p1" title="Kept"/>\nText');
    const r = parseReply('{"reply":"x","changes":[{"op":"replace_page","markdown":"<page title=\\"A\\">\\n[b1] # Hi\\n</page>"}]}');
    expect(r.changes).toEqual([{ op: "replace_page", markdown: "# Hi" }]);
  });
  it("drops changes that make no sense", () => {
    const r = parseReply('{"reply":"x","changes":[{"op":"explode"},{"op":"delete","block_ids":[]},{"op":"update","markdown":"no id"},{"op":"set_title","title":"  New  "}]}');
    expect(r.changes).toEqual([{ op: "set_title", title: "New" }]);
  });
});

describe("reading what to do around the page", () => {
  const read = (...changes: object[]) => parseReply(JSON.stringify({ reply: "ok", changes })).changes;

  it("takes a page's look only from what Dovli has, by id or by name", () => {
    expect(read({ op: "set_look", page: "p3", font: "Serif", cover: "Citrus", style: "Cherry Blossom", accent: "#AA3300", wide: true })).toEqual([
      { op: "set_look", page: "p3", look: { style: "blossom", cover: "g:citrus", font: "serif", accent: "#aa3300", wide: true } },
    ]);
    expect(read({ op: "set_look", font: "none", cover: null, style: "plain" })).toEqual([{ op: "set_look", look: { style: null, cover: null, font: null } }]);
    expect(read({ op: "set_look", font: "papyrus", cover: "https://evil.example/x.png", ink: "red" })).toEqual([]);
  });
  it("takes what to do with pages and the app, and drops what makes no sense", () => {
    expect(
      read(
        { op: "favorite", page: "p2" },
        { op: "move_page", page: "p2", inside: "top" },
        { op: "trash_page" },
        { op: "open_page", page: "p4" },
        { op: "set_icon", page: "p4", icon: "🗻" },
        { op: "set_theme", theme: "Night Desk" },
        { op: "create_page", kind: "board", title: "System", mermaid: "```mermaid\nflowchart LR\n A-->B\n```", inside: "p2" },
      ),
    ).toEqual([
      { op: "favourite", on: true, page: "p2" },
      { op: "move_page", page: "p2", inside: "top" },
      { op: "trash_page" },
      { op: "open_page", page: "p4" },
      { op: "set_icon", icon: "🗻", page: "p4" },
      { op: "set_theme", theme: "night-desk" },
      { op: "create_page", title: "System", markdown: "", kind: "board", mermaid: "flowchart LR\n A-->B", inside: "p2" },
    ]);
    expect(read({ op: "open_page" }, { op: "move_page", page: "p2" }, { op: "set_theme", theme: "neon" }, { op: "set_icon", icon: " " }, { op: "delete_everything" })).toEqual([]);
  });
  it("takes changes to a whiteboard's shapes", () => {
    expect(
      read(
        { op: "update_shape", shape: "s1", label: "API\n gateway", color: "light blue" },
        { op: "add_shape", label: "Cache", from: "s1", kind: "cylinder", side: "below" },
        { op: "connect", from: "s1", to: "Cache", label: "asks" },
        { op: "delete_shapes", shapes: ["s3"] },
        { op: "redraw_board", mermaid: "flowchart TD\n A-->B" },
      ),
    ).toEqual([
      { op: "update_shape", shape: "s1", label: "API gateway", color: "blue" },
      { op: "add_shape", label: "Cache", kind: "box", from: "s1", side: "below" },
      { op: "connect", from: "s1", to: "Cache", label: "asks" },
      { op: "delete_shapes", shapes: ["s3"] },
      { op: "redraw_board", mermaid: "flowchart TD\n A-->B" },
    ]);
    expect(read({ op: "update_shape", shape: "s1" }, { op: "update_shape", shape: "s1", color: "shiny" }, { op: "connect", from: "s1" }, { op: "add_shape", from: "s1" }, { op: "add_diagram" })).toEqual([]);
  });
  it("drops a change whose target is there but makes no sense, rather than making it somewhere else", () => {
    const bad = [{ id: "p2" }, ["p2"], true];
    for (const page of bad)
      for (const c of [
        { op: "replace_page", markdown: "gone" },
        { op: "delete", block_ids: ["b1"] },
        { op: "insert", markdown: "x" },
        { op: "set_title", title: "x" },
        { op: "set_look", font: "serif" },
        { op: "trash_page" },
        { op: "redraw_board", mermaid: "flowchart TD\n A-->B" },
      ]) {
        expect(read({ ...c, page })).toEqual([]);
        expect(read({ ...c, page_id: page })).toEqual([]);
      }
    for (const page of [null, "", " "]) expect(read({ op: "trash_page", page })).toEqual([{ op: "trash_page" }]); // says it means the open one
    expect(
      read(
        { op: "create_page", title: "x", inside: { id: "p2" } },
        { op: "create_page", title: "x", markdown: { text: "lost" } },
        { op: "create_page", title: "x", kind: "board", mermaid: ["lost"] },
        { op: "move_page", page: "p1", inside: ["p2"] },
        { op: "insert", position: "top of b3", markdown: "x" },
        { op: "insert", position: "after", block_id: { id: "b3" }, markdown: "x" },
        { op: "move", block_ids: ["b1"], position: 3 },
        { op: "delete", block_ids: ["b1", { id: "b2" }] },
        { op: "delete_shapes", shapes: ["s1", 4] },
        { op: "add_shape", label: "x", from: { id: "s1" } },
        { op: "favourite", on: "false" },
      ),
    ).toEqual([]);
  });
  it("takes a name every JavaScript object has as just a name", () => {
    for (const name of ["constructor", "__proto__", "toString", "valueOf"]) {
      expect(read({ op: "set_look", font: name }, { op: "set_look", style: name, cover: name, divider: name }, { op: "update_shape", shape: "s1", color: name }, { op: "set_theme", theme: name })).toEqual([]);
      for (const refs of [undefined, { pages: {}, shapes: {} }]) {
        expect(describeChange({ op: "trash_page", page: name }, refs).label).toBe(`Put “${name}” in the trash`);
        expect(describeChange({ op: "update_shape", shape: name, color: "blue" }, refs).label).toBe(`Colour “${name}” blue`);
      }
      // One saved by an earlier version is still shown when its conversation is opened again.
      expect(() => describeChange({ op: "set_look", look: { font: name as any } })).not.toThrow();
    }
  });
  it("asks for pages to read before it changes anything", () => {
    expect(parseReply('{"reply":"","read":["p3","p4","p5","p6","p7"],"changes":[{"op":"trash_page","page":"p3"}]}')).toEqual({ reply: "", changes: [], read: ["p3", "p4", "p5", "p6"] });
  });
  it("describes them with the page's and shape's names, never the short ids", () => {
    const refs = { pages: { p3: { id: "x", name: "Kyoto" } }, shapes: { s1: { id: "y", name: "Server" } } };
    expect(describeChange({ op: "trash_page", page: "p3" }, refs)).toEqual({ label: "Put “Kyoto” in the trash", kind: "remove" });
    expect(describeChange({ op: "insert", position: "end", markdown: "Hi", page: "p3" }, refs).label).toBe("Add at the end of “Kyoto”");
    expect(describeChange({ op: "set_look", look: { font: "serif", cover: "g:citrus" }, page: "p3" }, refs)).toEqual({ label: "Change the look of “Kyoto”", preview: "serif font, Citrus cover", kind: "look" });
    expect(describeChange({ op: "add_shape", label: "Cache", kind: "box", from: "s1" }, refs).label).toBe("Add “Cache” after “Server”");
  });
});

describe("a flowchart in a page", () => {
  it("is shown with its boxes, so they can be changed", () => {
    const l = pageListing([{ id: "f1", type: "flowchart", props: { scene: JSON.stringify({ mermaid: "flowchart LR\n  A[Phone] --> B[Server]" }) } }]);
    expect(l.text).toContain("A[Phone] --> B[Server]");
    expect(l.ids).toEqual(["f1"]);
  });
});

describe("changing a page", () => {
  const ids = () => pageListing(page());

  it("inserts after a block named by its number", () => {
    const blocks = page();
    const out = applyChanges(blocks, [{ op: "insert", position: "after", block_id: "b2", markdown: "Second line." }], ids());
    expect(blocksToMarkdown(out.blocks)).toContain("Ship on Friday.\n\nSecond line.");
    expect(out.done).toEqual(["Added 1 block"]);
    expect(blocks).toHaveLength(5); // the original is untouched
  });

  it("rewrites a block, keeping its id and what's nested inside", () => {
    const out = applyChanges(page(), [{ op: "update", block_id: "b3", markdown: "- [ ] Write the launch email" }], ids());
    const todo = out.blocks.find((b: any) => b.id === "id3");
    expect(todo.content[0].text).toBe("Write the launch email");
    expect(todo.children).toHaveLength(1);
    expect(out.focus).toBe("id3");
  });

  it("removes and moves blocks", () => {
    const out = applyChanges(
      page(),
      [
        { op: "delete", block_ids: ["b6"] },
        { op: "move", block_ids: ["b5"], position: "before", block_id: "b3" },
      ],
      ids(),
    );
    const md = blocksToMarkdown(out.blocks);
    expect(md).not.toContain("Notes go here");
    expect(md.indexOf("Record demo")).toBeLessThan(md.indexOf("Write the email"));
    expect(out.done).toEqual(["Removed 1 block", "Moved 1 block"]);
  });

  it("restructures the whole page but never loses sub-pages or sketches", () => {
    const blocks = [...page(), { id: "sub1", type: "subpage", props: { pageId: "p9" } }, { id: "fc1", type: "flowchart", props: {} }];
    const l = pageListing(blocks);
    const out = applyChanges(blocks, [{ op: "replace_page", markdown: '## Plan\n\nShip on Friday.\n\n<block id="fc1" type="flowchart"/>' }], l);
    const types = out.blocks.map((b: any) => b.type);
    expect(types).toContain("flowchart");
    expect(types[types.length - 1]).toBe("subpage"); // left out by the AI, kept at the end
    expect(out.done[1]).toMatch(/Kept 1 block/);
  });

  it("refuses to rewrite a page it couldn't read in full", () => {
    const out = applyChanges(page(), [{ op: "replace_page", markdown: "Gone" }], { ids: ["id1"], truncated: true });
    expect(out.blocks).toHaveLength(5);
    expect(out.skipped[0]).toMatch(/too long/);
  });

  it("reports blocks it couldn't find instead of failing", () => {
    const out = applyChanges(page(), [{ op: "update", block_id: "b99", markdown: "x" }], ids());
    expect(out.skipped[0]).toMatch(/Couldn't find/);
    expect(out.done).toEqual([]);
  });
});

describe("describing changes for review", () => {
  it("gives a short label, a plain preview and a kind for the icon", () => {
    expect(describeChange({ op: "insert", position: "end", markdown: "## Hello\n\n- **one**\n- two" })).toEqual({ label: "Add at the end", preview: "Hello · one · two", kind: "add" });
    expect(describeChange({ op: "delete", block_ids: ["b1", "b2"] })).toMatchObject({ label: "Remove 2 blocks", kind: "remove" });
    expect(describeChange({ op: "replace_page", markdown: "x", empties: true })).toEqual({ label: "Remove everything on this page", preview: "and leave only “x”", kind: "remove" });
    expect(describeChange({ op: "replace_page", markdown: "\u3164\u3164", empties: true })).toEqual({ label: "Remove everything on this page", kind: "remove" });
    expect(describeChange({ op: "replace_page", markdown: "", page: "p3", empties: true }, { pages: { p3: { id: "k", name: "Kyoto" } }, shapes: {} }).label).toBe("Remove everything on “Kyoto”");
    expect(describeChange({ op: "replace_page", markdown: "# Plan" })).toMatchObject({ label: "Restructure the whole page", kind: "restructure" });
  });
  it("calls a Mermaid block a flowchart, and lists its boxes", () => {
    const md = "```mermaid\nflowchart TD\n  A[Client (your phone)] -->|Give me my feed| B[Server]\n  B -->|Here are 20 posts| A\n  B --> C{Cached?}\n```";
    expect(describeChange({ op: "insert", position: "after", block_id: "b2", markdown: md })).toEqual({
      label: "Add a flowchart after a block",
      preview: "Flowchart: Client (your phone) → Server → Cached?",
      kind: "flowchart",
    });
    expect(flowchartSummary("graph LR\n  x((Start)) --> y([Stop])")).toBe("Start → Stop");
  });
  it("turns tables and markup into plain words", () => {
    expect(plainPreview("| Phase | Start |\n| --- | --- |\n| Plan | Mon |")).toBe("Phase · Start · Plan · Mon");
    expect(plainPreview("x".repeat(300)).length).toBeLessThan(170);
  });
  it("finds the blocks a change points at", () => {
    expect(changeTargets({ op: "delete", block_ids: ["b2", "b9"] }, ["x1", "x2"])).toEqual(["x2"]);
    expect(changeTargets({ op: "set_title", title: "t" }, ["x1"])).toEqual([]);
  });
});

describe("streaming the reply", () => {
  it("shows the reply word by word, before the JSON is complete", () => {
    const s = replyStream();
    expect(s.push('{"rep').reply).toBe("");
    expect(s.push('ly": "Adding a ').reply).toBe("Adding a ");
    expect(s.push('flow\\').reply).toBe("Adding a flow");
    expect(s.push('nchart \\"now\\"", "changes": [{"op": "insert"').reply).toBe('Adding a flow\nchart "now"');
    expect(s.push(', "markdown": "x"}, {"op": "delete"').changes).toBe(2);
  });
  it("streams a plain-text answer as it is", () => {
    const s = replyStream();
    s.push("The page is ");
    expect(s.push("about a launch.").reply).toBe("The page is about a launch.");
  });
});

describe("fixing words in place", () => {
  it("applies several fixes to the same block, keeping its id", () => {
    const blocks = markdownToBlocks("Their going to **ship** it on friday.", { newId: () => "p1" });
    const out = applyChanges(
      blocks,
      [
        { op: "replace_text", block_id: "b1", find: "Their going", replace: "They're going" },
        { op: "replace_text", block_id: "b1", find: "friday", replace: "Friday" },
      ],
      { ids: ["p1"], truncated: false },
    );
    expect(blocksToMarkdown(out.blocks)).toBe("They're going to **ship** it on Friday.");
    expect(out.blocks[0].id).toBe("p1");
    expect(out.done).toEqual(["Fixed 2 places in the wording"]);
  });
  it("finds quotes that differ in quote marks, spaces or bold", () => {
    expect(findLoose("We **really** can’t wait", "really can't  wait")).not.toBeNull();
    expect(findLoose("Nothing here", "missing words")).toBeNull();
  });
  it("says so when the words aren't there any more", () => {
    const out = applyChanges(markdownToBlocks("Hello", { newId: () => "p1" }), [{ op: "replace_text", block_id: "b1", find: "Goodbye", replace: "Hi" }], { ids: ["p1"], truncated: false });
    expect(out.skipped[0]).toMatch(/Couldn't find “Goodbye”/);
  });
});

describe("document review", () => {
  it("reads findings, most serious first, with their fixes as changes", () => {
    const raw = JSON.stringify({
      reply: "Clear plan, but the goals are vague.",
      score: 6,
      findings: [
        { severity: "low", title: "Inconsistent capitals", why: "Looks careless.", quote: "friday", fix: { op: "replace_text", block_id: "b2", find: "friday", replace: "Friday" } },
        { severity: "high", title: "Goals can't be measured", why: "Nobody can tell when you're done.", quote: "Define clear objectives" },
        { severity: "nope", why: "Missing owner for each phase." },
      ],
    });
    const r = parseReview(raw, "full");
    expect(r.reply).toBe("Clear plan, but the goals are vague.");
    expect(r.review.score).toBe(6);
    expect(r.review.findings.map((f) => f.severity)).toEqual(["high", "medium", "low"]);
    expect(r.review.findings[2]).toMatchObject({ title: "Inconsistent capitals", change: 0 });
    expect(r.changes).toEqual([{ op: "replace_text", block_id: "b2", find: "friday", replace: "Friday" }]);
  });
  it("falls back to a normal answer when it isn't a review", () => {
    expect(parseReview("Looks good to me.", "grammar")).toMatchObject({ reply: "Looks good to me.", review: { findings: [] } });
  });
});

describe("spotting text diagrams", () => {
  const code = (content: string, language = "text") => ({ id: `c${content.length}`, type: "codeBlock", props: { language }, content: [{ type: "text", text: content, styles: {} }] });
  it("spots a diagram drawn with arrows", () => {
    const dns = "You type: swiggy.com\n     │\n     ▼\n1. Browser checks its own memory (cache)  ── found? → done\n     │ not found\n     ▼\n2. Asks your internet provider's DNS server";
    expect(findTextDiagrams([code(dns)])).toEqual([{ id: `c${dns.length}`, kind: "text", code: dns }]);
  });
  it("spots Mermaid that isn't drawn yet", () => {
    expect(findTextDiagrams([code("flowchart TD\n  A --> B", "text")])[0].kind).toBe("mermaid");
  });
  it("leaves real code and short snippets alone", () => {
    expect(findTextDiagrams([code("const f = (a) => a + 1;\nconst g = (b) => b * 2;\nreturn f(g(1));", "js"), code("a -> b", "text")])).toEqual([]);
  });
});

describe("a plain question", () => {
  it("is one the AI is told to answer in the chat", () => {
    for (const q of ["Explain this flowchart in plain words, step by step.", "Explain what this is about, in plain words.", "What does DNS do?", "Why is the server step needed?", "Is this correct?"])
      expect(plainQuestion(q), q).toBe(true);
  });
  it("is not a request, in whatever words", () => {
    for (const q of [
      "Make this into a flowchart and put it right after it",
      "Star the Kyoto page",
      "Can you open my grocery list?",
      "Is it possible to switch to a dark theme?",
      "How about we move this into Trips",
      "Call this page Kyoto 2027",
      "इसे छोटा करो",
      "Yes please",
    ])
      expect(plainQuestion(q), q).toBe(false);
  });
});

describe("hiding block ids in replies", () => {
  it("says 'that block' instead of the AI's ids, and leaves other text alone", () => {
    expect(hideIds("Added an explanation right after block **b2**.")).toBe("Added an explanation right after that block.");
    expect(hideIds("I'd merge blocks b4 and b5.")).toBe("I'd merge those blocks.");
    expect(hideIds("[b3] Take vitamin b12 daily.")).toBe("Take vitamin b12 daily.");
    expect(hideIds("Renamed the Server box (s1) on System [p3].")).toBe("Renamed the Server box on System.");
  });
});
