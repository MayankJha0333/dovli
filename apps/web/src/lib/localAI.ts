// Using the Claude Code or Codex already on this computer (desktop app only).
//
// localFetch answers the same requests as Dovli's AI routes, in the same form, so the writing help,
// the assistant and the tutor don't know the difference. The request is made by the same code as on
// the server (aiTasks.ts); the app's main process gives it to the program (see
// apps/desktop/src/main/localAI.ts). Nothing goes through Dovli's server.

import type { AICall, AITurn } from "./aiTasks";
import { desktop } from "./desktop";
import { LOCAL_AI, LOCAL_AI_EFFORTS, isLocalAI, isModelName, type LocalAIEffort, type LocalAIId, type LocalAIReply } from "./localAITypes";

const KEY = "dovli.ai.local.v1";

/** The one chosen on this computer. */
export interface LocalChoice {
  app: LocalAIId;
  /** One of the app's listed models, a name the person typed, or null for the app's own default. */
  model: string | null;
  /** Codex only: how hard it thinks. */
  effort?: LocalAIEffort;
}

export function readChoice(): LocalChoice | null {
  if (!desktop?.localAI) return null;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!isLocalAI(v?.app)) return null;
    const info = LOCAL_AI[v.app as LocalAIId];
    const model = info.models.some((m) => m.id === v.model) || isModelName(v.model) ? v.model : info.defaultModel;
    return { app: v.app, model, ...(v.app === "codex" && LOCAL_AI_EFFORTS.includes(v.effort) ? { effort: v.effort } : {}) };
  } catch {
    return null;
  }
}

export function saveChoice(choice: LocalChoice | null) {
  try {
    if (choice) localStorage.setItem(KEY, JSON.stringify(choice));
    else localStorage.removeItem(KEY);
  } catch {
    /* lasts until the app closes */
  }
}

/** The programs take one message, so a conversation is written out, with the newest message last. */
export function asPrompt({ prompt, messages }: Pick<AICall, "prompt" | "messages">): string {
  if (!messages?.length) return prompt ?? "";
  const last = messages[messages.length - 1];
  const before = messages.slice(0, -1);
  if (!before.length) return last.content;
  const who = (t: AITurn) => (t.role === "user" ? "person" : "you");
  return `The conversation so far:\n${before.map((t) => `<turn from="${who(t)}">\n${t.content}\n</turn>`).join("\n")}\n\nAnswer the person's newest message:\n\n${last.content}`;
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

export async function localFetch(choice: LocalChoice, path: string, init: { body: string; signal?: AbortSignal }): Promise<Response> {
  const { assistantTask, tutorTask, writingTask } = await import("./aiTasks");
  const body = JSON.parse(init.body);
  const ask = async (call: AICall, onText: (text: string) => void): Promise<LocalAIReply> => {
    const id = crypto.randomUUID();
    const stop = () => desktop!.localAI.cancel(id);
    if (init.signal?.aborted) throw new DOMException("stopped", "AbortError");
    init.signal?.addEventListener("abort", stop);
    try {
      return await desktop!.localAI.run(id, { ...choice, system: call.system, prompt: asPrompt(call) }, onText);
    } finally {
      init.signal?.removeEventListener("abort", stop);
    }
  };

  if (path === "/api/ai") {
    const task = writingTask(body);
    if ("error" in task) return json({ error: task.error }, task.status);
    const out = await ask(task, () => {});
    return "error" in out ? json(out, 502) : json({ text: out.text, own: true });
  }

  const task = path === "/api/ai/tutor" ? tutorTask(body) : assistantTask(body);
  if ("error" in task) return json({ error: task.error }, task.status);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (o: object) => controller.enqueue(encoder.encode(`${JSON.stringify(o)}\n`));
      try {
        const out = await ask(task.call, (text) => task.piece(text).forEach(send));
        send("error" in out ? { type: "error", error: out.error } : { ...task.finish(out.text), own: true, tokens: out.tokens });
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8" } });
}
