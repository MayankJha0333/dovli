import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { codexArgs, codexOff, createLocalAI, explain, findProgram, parseLocalRequest, readClaudeLine, readCodexLine } from "../src/main/localAI";

// Stand-ins for the real programs: small scripts on a PATH of their own, so finding, starting,
// reading and stopping them is all real.
let dir = "";
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dovli-local-ai-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const program = (name: string, js: string) => fs.writeFileSync(path.join(dir, name), `#!${process.execPath}\nconst args = process.argv.slice(2);\nconst out = (o) => console.log(JSON.stringify(o));\n${js}`, { mode: 0o755 });
const service = (timeoutMs?: number) => createLocalAI({ findPath: async () => dir, timeoutMs });
const ask = { model: null, system: "Be brief.", prompt: "Hello" };

describe.skipIf(process.platform === "win32")("running the programs", () => {
  it("says which are missing, signed out and ready", async () => {
    expect(await service().status()).toEqual({ "claude-code": "missing", codex: "missing" });
    program("claude", "out({ loggedIn: false });");
    program("codex", "process.exit(args.join(' ') === 'login status' ? 0 : 1);");
    expect(await service().status()).toEqual({ "claude-code": "signed-out", codex: "ready" });
  });

  it("gives Claude Code the words and streams its answer, with its tools off", async () => {
    program(
      "claude",
      `const fs = require("fs");
       const system = fs.readFileSync(args[args.indexOf("--system-prompt-file") + 1], "utf8");
       const asked = fs.readFileSync(0, "utf8");
       const piece = (text) => out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
       piece(system + "|"); piece(asked);
       out({ type: "result", is_error: false, result: system + "|" + asked + "|" + args[args.indexOf("--tools") + 1] + "|" + args.includes("--safe-mode") + "|" + process.cwd(), usage: { input_tokens: 5, output_tokens: 2 } });`,
    );
    const pieces: string[] = [];
    const reply = await service().run("1", { app: "claude-code", ...ask }, (t) => pieces.push(t));
    expect(pieces).toEqual(["Be brief.|", "Hello"]);
    expect(reply).toMatchObject({ tokens: 7, text: expect.stringMatching(/^Be brief\.\|Hello\|\|true\|/) });
    // It ran in a folder of its own, gone afterwards.
    const cwd = (reply as { text: string }).text.split("|")[4];
    expect(path.basename(cwd)).toMatch(/^dovli-ai-/);
    expect(fs.existsSync(cwd)).toBe(false);
  });

  it("turns Codex's tools off, and won't run one that can't", async () => {
    const codex = (features: string) =>
      program("codex", `if (args[0] === "features") { console.log(${JSON.stringify(features)}); process.exit(); }
        out({ type: "item.completed", item: { type: "agent_message", phase: "commentary", text: "Let me look." } });
        out({ type: "item.completed", item: { type: "agent_message", phase: "final_answer", text: args.filter((_, i) => args[i - 1] === "--disable").join() } });
        out({ type: "turn.completed", usage: { input_tokens: 3, output_tokens: 1 } });`);
    codex("shell_tool   stable  true\nhooks   stable  true\nsomething_new   stable  true");
    expect(await service().run("1", { app: "codex", ...ask }, () => {})).toEqual({ text: "shell_tool,hooks", tokens: 4 });
    codex("hooks   stable  true");
    expect(await service().run("2", { app: "codex", ...ask }, () => {})).toEqual({ error: expect.stringContaining("Update Codex") });
  });

  it("explains a failure, and stops when asked or when it takes too long", async () => {
    program("claude", `out({ type: "result", is_error: true, result: "Not logged in · Please run /login" }); process.exitCode = 1;`);
    expect(await service().run("1", { app: "claude-code", ...ask }, () => {})).toEqual({ error: "Claude Code is signed out. Run “claude auth login” in a terminal, then try again." });
    program("claude", `out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "…" } } }); setInterval(() => {}, 1000);`);
    expect(await service(300).run("2", { app: "claude-code", ...ask }, () => {})).toEqual({ error: expect.stringContaining("took too long") });
    const s = service();
    expect(await s.run("3", { app: "claude-code", ...ask }, () => s.cancel("3"))).toHaveProperty("error");
  });
});

describe("the pieces", () => {
  it("finds a program only by full path, and only a real .exe on Windows", () => {
    fs.writeFileSync(path.join(dir, "claude.cmd"), "", { mode: 0o755 });
    fs.writeFileSync(path.join(dir, "codex"), "", { mode: 0o644 });
    expect(findProgram("claude", dir, "win32")).toBeNull();
    if (process.platform !== "win32") expect(findProgram("codex", dir, "darwin")).toBeNull(); // can't be run
    expect(findProgram("claude", ".:relative", "darwin")).toBeNull();
  });
  it("reads each program's lines, skipping what isn't an answer", () => {
    for (const read of [readClaudeLine, readCodexLine]) for (const line of ["", "WARNING: plain words", "null", '{"type":"other"}']) expect(read(line)).toEqual({});
    expect(readCodexLine('{"type":"item.completed","item":{"type":"error","message":"a warning"}}')).toEqual({});
    expect(readCodexLine('{"type":"turn.failed","error":{"message":"no such model"}}')).toEqual({ error: "no such model" });
  });
  it("only turns off features this Codex has", () => {
    expect(codexOff("shell_tool stable true\nview_image stable true")).toEqual(["shell_tool", "view_image"]);
    expect(codexOff("")).toBeNull();
    expect(codexArgs(null, 'C:\\a "b"\\i.md', "/x", ["shell_tool"])).toContain('model_instructions_file="C:\\\\a \\"b\\"\\\\i.md"');
  });
  it("passes on other failures in the program's words", () => {
    expect(explain("claude-code", "You've hit your limit · resets 5pm")).toBe("Claude Code says: You've hit your limit · resets 5pm");
    expect(explain("claude-code", "error: unknown option '--safe-mode'")).toContain("Update Claude Code");
    expect(explain("codex", " ")).toBe("Codex couldn't finish that. Please try again.");
  });
  it("lets only known programs and models through from the window", () => {
    expect(parseLocalRequest({ app: "claude-code", ...ask, model: "sonnet", extra: 1 })).toEqual({ app: "claude-code", ...ask, model: "sonnet" });
    expect(parseLocalRequest({ app: "rm", ...ask })).toBeNull();
    expect(parseLocalRequest({ app: "codex", ...ask, model: "--dangerously-bypass-approvals-and-sandbox" })).toBeNull();
    expect(parseLocalRequest({ app: "codex", ...ask, prompt: undefined })).toBeNull();
    expect(parseLocalRequest(null)).toBeNull();
  });
  it("takes a model name the person typed, and how hard Codex should think, but nothing that could be an option", () => {
    const ask = { system: "s", prompt: "p" };
    expect(parseLocalRequest({ app: "codex", ...ask, model: "gpt-5.1-codex", effort: "high" })).toEqual({ app: "codex", ...ask, model: "gpt-5.1-codex", effort: "high" });
    expect(parseLocalRequest({ app: "claude-code", ...ask, model: "claude-opus-4-5[1m]" })).toEqual({ app: "claude-code", ...ask, model: "claude-opus-4-5[1m]" });
    expect(parseLocalRequest({ app: "claude-code", ...ask, model: "sonnet", effort: "high" })).toEqual({ app: "claude-code", ...ask, model: "sonnet" });
    expect(parseLocalRequest({ app: "codex", ...ask, model: "a b" })).toBeNull();
    expect(parseLocalRequest({ app: "codex", ...ask, model: "-m" })).toBeNull();
    expect(parseLocalRequest({ app: "codex", ...ask, model: null, effort: "max; rm" })).toBeNull();
    expect(codexArgs(null, "/i.md", "/x", [], "high")).toContain('model_reasoning_effort="high"');
    expect(codexArgs(null, "/i.md", "/x", [])).toContain('model_reasoning_effort="low"');
  });
});
