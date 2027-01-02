// The assistant: a conversation beside the page, like Craft's Assistant panel.
// POST { messages, page or board, workspace, reads, mode, preferences } → { reply, changes }, or { read } when it
// needs to see other pages first (the app sends them and asks again)
//
// The app sends the conversation and the open page as numbered blocks ([b1] # Title …, see
// lib/assistantCore.ts). The AI answers with a JSON object: a short reply, and the changes to make.
// Nothing is changed here: the app checks the changes and applies them in the editor, in one step
// the person can undo. The same AI is used as everywhere else (Dovli AI on Groq, or the person's own
// Anthropic/OpenAI key), and Dovli AI's monthly allowance counts it.

import { NextResponse } from "next/server";
import { assistantTask } from "@/lib/aiTasks";
import { AIProviderError, streamAI } from "@/lib/server/aiCore";
import { LIMIT, addUsage, engineFor, usedThisMonth } from "@/lib/server/aiEngine";
import { firebaseOnServer, userFromRequest } from "@/lib/server/firebaseAdmin";
import { noStore, sameOrigin } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY = 240_000; // characters

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "That request came from another site." }, { status: 403, headers: noStore });

  let body: any;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY)
      return NextResponse.json(
        {
          error: "That page is too long for the assistant. Try a shorter page.",
        },
        { status: 413, headers: noStore },
      );
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "That request didn't make sense." }, { status: 400, headers: noStore });
  }

  const user = firebaseOnServer ? await userFromRequest(req) : null;
  if (firebaseOnServer && !user) return NextResponse.json({ error: "Sign in to use the assistant." }, { status: 401, headers: noStore });

  const { engine, own } = await engineFor(req, user);
  if (!engine)
    return NextResponse.json(
      {
        error: "AI isn't set up yet. Connect your own AI key (Groq, OpenRouter, Anthropic or OpenAI) in Settings → AI.",
      },
      { status: 503, headers: noStore },
    );
  const used = own ? null : await usedThisMonth(user?.id ?? null);
  if (used !== null && used >= LIMIT) {
    return NextResponse.json(
      {
        error: "You've used this month's Dovli AI allowance. It resets on the 1st, or connect your own key in Settings → AI.",
      },
      { status: 429, headers: noStore },
    );
  }

  const task = assistantTask(body);
  if ("error" in task) return NextResponse.json({ error: task.error }, { status: task.status, headers: noStore });

  // The answer streams back as lines of JSON: {"type":"reply","text"} while the reply is being
  // written (the whole reply so far), {"type":"progress","changes"} while changes are being written,
  // then {"type":"done", reply, changes, …} or {"type":"error", error, code}.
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
          if (e.kind !== "busy") console.error("[dovli] assistant error", engine.provider, e.kind, e.message);
          const where = own && e.kind === "key" ? " Change it in Settings → AI." : "";
          send({ type: "error", error: e.message.replace(/ Check you copied all of it\.$/, "") + where, code: e.kind });
        } else {
          console.error("[dovli] assistant failed", e);
          // While developing, say what went wrong; the live site keeps it plain.
          const detail = process.env.NODE_ENV !== "production" && e instanceof Error ? ` (${e.message})` : "";
          send({ type: "error", error: `The assistant couldn't finish that. Please try again.${detail}` });
        }
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { ...noStore, "content-type": "application/x-ndjson; charset=utf-8", "x-accel-buffering": "no" },
  });
}
