// Dovli's AI writing help.
// GET tells the app which AI is in use (Dovli AI, or the person's own Groq, OpenRouter, Anthropic or OpenAI key), whether
// it's ready, and how much of this month's Dovli AI allowance is used.
// POST runs one action (rewrite, shorten, fix, translate, summarise, review…) on a piece of text.
//
// Which AI answers, and the monthly allowance, live in lib/server/aiEngine.ts. What each action asks
// the AI is in lib/aiTasks.ts.

import { NextResponse } from "next/server";
import { writingTask, type WritingBody } from "@/lib/aiTasks";
import { firebaseOnServer, userFromRequest } from "@/lib/server/firebaseAdmin";
import { AIProviderError, callAI } from "@/lib/server/aiCore";
import { canStoreKeys } from "@/lib/server/aiKeys";
import { LIMIT, addUsage, builtIn, engineFor, month, ownChoice, usedThisMonth } from "@/lib/server/aiEngine";
import { noStore } from "@/lib/server/http";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = firebaseOnServer ? await userFromRequest(req) : null;
  const choice = await ownChoice(req, user);
  // Their own key; or only a Dovli AI model choice (no key: the allowance still applies).
  const own = choice?.apiKey ? choice : null;
  const used = own ? null : await usedThisMonth(user?.id ?? null);
  const needsSignIn = firebaseOnServer && !user;
  return NextResponse.json(
    {
      available: !needsSignIn && (!!own || !!builtIn),
      reason: needsSignIn ? "sign-in" : !own && !builtIn ? "no-key" : null,
      provider: own?.provider ?? "groq",
      model: own?.model ?? (choice?.provider === "groq" && builtIn?.provider === "groq" ? choice.model : (builtIn?.model ?? null)),
      keyHint: own?.keyHint ?? null,
      dovliAI: !!builtIn,
      // Whether people can connect their own key here: with accounts, the server needs a secret to seal keys with.
      canConnect: firebaseOnServer ? canStoreKeys() : true,
      keyStorage: firebaseOnServer ? "account" : "device",
      limit: LIMIT,
      month: month(),
      used: used ?? 0,
      source: used === null ? "device" : "account",
    },
    { headers: noStore },
  );
}

export async function POST(req: Request) {
  let body: WritingBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "That request didn't make sense." }, { status: 400 });
  }
  const task = writingTask(body);
  if ("error" in task) return NextResponse.json({ error: task.error }, { status: task.status });

  // With accounts turned on, AI needs a signed-in person, so their allowance (or key) can be found.
  const user = firebaseOnServer ? await userFromRequest(req) : null;
  if (firebaseOnServer && !user) return NextResponse.json({ error: "Sign in to use AI." }, { status: 401 });

  const { engine, own } = await engineFor(req, user);
  if (!engine) {
    return NextResponse.json({ error: "AI isn't set up yet. Connect your own AI key (Groq, OpenRouter, Anthropic or OpenAI) in Settings → AI." }, { status: 503 });
  }

  // Dovli AI has a monthly allowance; people's own keys don't.
  const used = own ? null : await usedThisMonth(user?.id ?? null);
  if (used !== null && used >= LIMIT) {
    return NextResponse.json({ error: "You've used this month's Dovli AI allowance. It resets on the 1st, or connect your own key in Settings → AI." }, { status: 429 });
  }

  try {
    const out = await callAI({ ...engine, ...task });
    const spent = out.inputTokens + out.outputTokens;
    const total = user && !own ? await addUsage(user.id, spent).catch(() => null) : null;
    return NextResponse.json({
      text: out.text,
      usage: { input_tokens: out.inputTokens, output_tokens: out.outputTokens },
      own: !!own,
      used: total ?? undefined,
      limit: LIMIT,
    });
  } catch (e) {
    if (e instanceof AIProviderError) {
      if (e.kind !== "busy") console.error("[dovli] AI error", engine.provider, e.kind, e.message);
      // A key that stopped working (revoked, expired) is fixed in Settings, so say where.
      const where = own && e.kind === "key" ? " Change it in Settings → AI." : "";
      return NextResponse.json({ error: e.message.replace(/ Check you copied all of it\.$/, "") + where, code: e.kind }, { status: e.status });
    }
    console.error("[dovli] AI failed", e);
    return NextResponse.json({ error: "AI couldn't finish that. Please try again." }, { status: 502 });
  }
}
