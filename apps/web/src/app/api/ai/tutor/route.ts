// The whiteboard tutor: a lesson taught step by step on a board, by a mascot that explains in a
// speech bubble while the board fills in (see lib/tutorCore.ts for what a lesson is made of).
// POST { task, topic, plan?, index?, history?, last?, question?, board? }
//
//   task "plan"   → the lesson's title and steps
//   task "step"   → one step: what the mascot says, and what to draw
//   task "again"  → the same step explained another way
//   task "doubt"  → an answer to the learner's question, with the board's words as context
//
// One small request per step, so no answer is long enough to hit the time limit. Nothing is drawn
// here: the app checks the answer and places it on the board itself (lib/tutorLayout.ts). The same
// AI is used as everywhere else (Dovli AI, or the person's own key), and Dovli AI's monthly
// allowance counts it.

import { NextResponse } from "next/server";
import { tutorTask } from "@/lib/aiTasks";
import { AIProviderError, streamAI } from "@/lib/server/aiCore";
import { LIMIT, addUsage, engineFor, usedThisMonth } from "@/lib/server/aiEngine";
import { firebaseOnServer, userFromRequest } from "@/lib/server/firebaseAdmin";
import { noStore, sameOrigin } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY = 40_000; // characters
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: noStore });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("That request came from another site.", 403);

  let body: any;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return fail("That's too much to ask at once. Try a shorter question.", 413);
    body = JSON.parse(text);
  } catch {
    return fail("That request didn't make sense.", 400);
  }

  const user = firebaseOnServer ? await userFromRequest(req) : null;
  if (firebaseOnServer && !user) return fail("Sign in to ask.", 401);

  const { engine, own } = await engineFor(req, user);
  if (!engine) return fail("AI isn't set up yet. Connect your own AI key (Groq, OpenRouter, Anthropic or OpenAI) in Settings → AI.", 503);
  const used = own ? null : await usedThisMonth(user?.id ?? null);
  if (used !== null && used >= LIMIT) return fail("You've used this month's Dovli AI allowance. It resets on the 1st, or connect your own key in Settings → AI.", 429);

  const task = tutorTask(body);
  if ("error" in task) return fail(task.error, task.status);

  // The answer streams back as lines of JSON: {"type":"say","text"} while the mascot's words are
  // being written (all of them so far), then {"type":"done", plan | step, …} or {"type":"error", error}.
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(o)}\n`));
      try {
        const out = await streamAI(
          { ...engine, ...task.call },
          (piece) => task.piece(piece).forEach(send),
          { timeoutMs: 55_000 },
        );
        const spent = out.inputTokens + out.outputTokens;
        const total = user && !own ? await addUsage(user.id, spent).catch(() => null) : null;
        send({ ...task.finish(out.text), own, used: total ?? undefined, limit: LIMIT, tokens: spent });
      } catch (e) {
        if (e instanceof AIProviderError) {
          if (e.kind !== "busy") console.error("[dovli] tutor error", engine.provider, e.kind, e.message);
          const where = own && e.kind === "key" ? " Change it in Settings → AI." : "";
          send({ type: "error", error: e.message.replace(/ Check you copied all of it\.$/, "") + where, code: e.kind });
        } else {
          console.error("[dovli] tutor failed", e);
          const detail = process.env.NODE_ENV !== "production" && e instanceof Error ? ` (${e.message})` : "";
          send({ type: "error", error: `I couldn't finish that answer. Please try again.${detail}` });
        }
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { ...noStore, "content-type": "application/x-ndjson; charset=utf-8", "x-accel-buffering": "no" },
  });
}
