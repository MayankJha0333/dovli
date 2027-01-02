import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalAIReply, LocalAIRequest } from "./localAITypes";

// The desktop app's bridge, with the program itself stubbed: `answer` is what it "says", in pieces.
let answer: string[] = [];
let reply: LocalAIReply | null = null;
const asked: LocalAIRequest[] = [];
const cancelled: string[] = [];
vi.mock("./desktop", () => ({
  desktop: {
    localAI: {
      run: async (_id: string, request: LocalAIRequest, onText: (t: string) => void) => {
        asked.push(request);
        answer.forEach(onText);
        return reply ?? { text: answer.join(""), tokens: 12 };
      },
      cancel: (id: string) => cancelled.push(id),
    },
  },
}));

const { asPrompt, localFetch } = await import("./localAI");
const choice = { app: "claude-code" as const, model: "sonnet" };
const call = (path: string, body: unknown, signal?: AbortSignal) => localFetch(choice, path, { body: JSON.stringify(body), signal });
const lines = async (res: Response) => (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));

beforeEach(() => {
  answer = [];
  reply = null;
  asked.length = 0;
});

describe("AI on this computer", () => {
  it("answers the writing help like the server does", async () => {
    answer = ["The cat."];
    const res = await call("/api/ai", { action: "fix", text: "Teh cat." });
    expect(await res.json()).toEqual({ text: "The cat.", own: true });
    expect(asked[0]).toMatchObject({ ...choice, system: expect.stringContaining("writing assistant inside Dovli"), prompt: expect.stringContaining("<text>\nTeh cat.\n</text>") });
    expect((await call("/api/ai", { action: "fix", text: " " })).status).toBe(400);
  });
  it("streams the assistant's reply, then its checked changes", async () => {
    answer = ['{"reply":"Added', ' it.","changes":[{"op":"insert","position":"end","markdown":"Hi"},{"op":"nonsense"}]}'];
    const got = await lines(await call("/api/ai/assistant", { messages: [{ role: "user", content: "Add a greeting" }], page: { title: "T", listing: "[b1] x" }, mode: "edit" }));
    expect(got[0]).toEqual({ type: "reply", text: "Added" });
    expect(got.at(-1)).toMatchObject({ type: "done", reply: "Added it.", changes: [{ op: "insert" }], own: true, tokens: 12 });
    expect(got.at(-1).changes).toHaveLength(1);
  });
  it("plans a lesson, and passes on a failure", async () => {
    answer = ['{"title":"Tides","steps":[{"title":"One","goal":"g"},{"title":"Two","goal":"g"}]}'];
    expect((await lines(await call("/api/ai/tutor", { task: "plan", topic: "tides" }))).at(-1)).toMatchObject({ type: "done", plan: { title: "Tides" } });
    reply = { error: "Claude Code is signed out." };
    expect(await lines(await call("/api/ai/tutor", { task: "plan", topic: "tides" }))).toEqual([{ type: "error", error: "Claude Code is signed out." }]);
    expect((await call("/api/ai", { action: "fix", text: "x" })).status).toBe(502);
  });
  it("writes a conversation out with the newest message last", () => {
    expect(asPrompt({ messages: [{ role: "user", content: "A" }] })).toBe("A");
    const text = asPrompt({ messages: [{ role: "user", content: "A" }, { role: "assistant", content: "B" }, { role: "user", content: "C" }] });
    expect(text).toMatch(/<turn from="person">\nA\n<\/turn>\n<turn from="you">\nB\n<\/turn>[\s\S]*\n\nC$/);
  });
});

import { isModelName } from "./localAITypes";
import { boardRoute } from "./boardActions";

describe("a model name the person types", () => {
  it("takes real model names", () => {
    for (const ok of ["sonnet", "gpt-5.1-codex", "claude-opus-4-5", "opus[1m]", "o3", "provider:model.v2"]) expect(isModelName(ok)).toBe(true);
  });
  it("refuses anything that could be an option or a second word", () => {
    for (const bad of ["", "-m", "--model", "a b", "x;rm", "$(id)", "a/b", "é", "x".repeat(81), null, 3]) expect(isModelName(bad)).toBe(false);
  });
});

describe("what a request on a whiteboard is for", () => {
  it("spots saving the answer as a note", () => {
    for (const t of ["save this as a note", "save as a note", "Make notes from this", "turn it into a page", "create a doc of this board"]) expect(boardRoute(t)).toBe("note");
  });
  it("spots putting the board into a note", () => {
    for (const t of ["add this board to my meeting notes", "attach it to a note", "link this whiteboard to a page", "connect this to my notes page"]) expect(boardRoute(t)).toBe("attach");
  });
  it("gives a request to change or manage something to the assistant", () => {
    for (const t of [
      "rename the Server box to API gateway and add a Cache box after it",
      "Update its nodes",
      "please colour the database green",
      "can you connect Phone to Server?",
      "delete the last two boxes",
      "add a Notes box to this board",
      "make a page for my shopping list",
      "open the Kyoto page",
      "I want you to tidy this up",
    ])
      expect(boardRoute(t), t).toBe("do");
  });
  it("leaves questions, and anything to be drawn, to the guide", () => {
    for (const t of ["how does DNS work?", "what is a page fault?", "explain note-taking methods", "why is the sky blue", "make a flowchart of how login works", "create a simple diagram about tides", "REST vs GraphQL", "draw the water cycle"])
      expect(boardRoute(t), t).toBe("explain");
  });
});
