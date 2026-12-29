// Talking to Dovli's AI routes (/api/ai and /api/ai/connection), and keeping a per-device count of
// this month's use. When signed in, the server keeps the real count per account and enforces the
// monthly Dovli AI allowance. People can also connect their own Groq, OpenRouter, Anthropic or OpenAI key:
// with accounts, the server keeps it sealed; without accounts, it stays on this device. In the desktop
// app they can use the Claude Code or Codex on their computer instead (localAI.ts).

import { useSyncExternalStore } from "react";
import { PROVIDERS, isOwnProvider, type ModelOption, type OwnProviderId, type ProviderId } from "./aiProviders";
import { auth } from "./auth";
import { localFetch, readChoice, saveChoice, type LocalChoice } from "./localAI";
import { LOCAL_AI } from "./localAITypes";

export { PROVIDERS, type OwnProviderId, type ProviderId };

export type AIAction = "improve" | "shorten" | "longer" | "fix" | "friendly" | "professional" | "translate" | "summarize" | "continue" | "custom" | "review";

export interface AIUsage {
  /** Dovli AI tokens used this month (a token is roughly ¾ of a word). */
  used: number;
  limit: number;
  month: string;
  /** True when AI can be used right now (Dovli AI, or a connected key). */
  available: boolean;
  /** Why not: "sign-in" (sign in first) or "no-key" (no Dovli AI on this server and no key connected). */
  reason: "sign-in" | "no-key" | null;
  /** Where the count comes from: the account (server) or this device. */
  source: "account" | "device";
  /** The AI in use: groq is Dovli AI; anthropic/openai are the person's own key. */
  provider: ProviderId;
  model: string | null;
  /** Last 4 characters of a connected key. */
  keyHint: string | null;
  /** Whether this server offers Dovli AI at all. */
  dovliAI: boolean;
  /** Whether people can connect their own key here. */
  canConnect: boolean;
  /** Where a connected key lives. */
  keyStorage: "account" | "device";
  /** False until the first answer from the server. */
  loaded: boolean;
  /** Claude Code or Codex on this computer, when that's what answers instead (desktop app). */
  local: LocalChoice | null;
}

const KEY = "dovli.ai.usage.v1";
const DEVICE_KEY = "dovli.ai.key.v1"; // only without accounts
const DEVICE_MODEL = "dovli.ai.dovliModel.v1"; // Dovli AI's model, only without accounts
const monthNow = () => new Date().toISOString().slice(0, 7);

let usage: AIUsage = {
  used: 0,
  limit: 0,
  month: monthNow(),
  available: false,
  reason: null,
  source: "device",
  provider: "groq",
  model: null,
  keyHint: null,
  dovliAI: false,
  canConnect: false,
  keyStorage: "account",
  loaded: false,
  local: null,
};
/** What the app sees: with an AI on this computer in use, it's ready whatever the server says. */
const withLocal = (u: AIUsage, local: LocalChoice | null): AIUsage => (local ? { ...u, local, available: true, reason: null, loaded: true } : u);
let view = withLocal(usage, readChoice());
const listeners = new Set<() => void>();
const set = (patch: Partial<AIUsage>, local = view.local) => {
  usage = { ...usage, ...patch };
  view = withLocal(usage, local);
  listeners.forEach((l) => l());
};

function readLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (raw.month === monthNow()) usage = { ...usage, used: raw.used ?? 0 };
  } catch {
    /* ignore */
  }
}

function saveLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ month: usage.month, used: usage.used }));
  } catch {
    /* ignore */
  }
}

/* A key kept on this device (only when Dovli runs without accounts). */
type DeviceKey = { provider: OwnProviderId; model: string; key: string };
function deviceKey(): DeviceKey | null {
  try {
    const v = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? "null");
    return v && isOwnProvider(v.provider) && typeof v.key === "string" ? v : null;
  } catch {
    return null;
  }
}
function setDeviceKey(v: DeviceKey | null) {
  try {
    if (v) localStorage.setItem(DEVICE_KEY, JSON.stringify(v));
    else localStorage.removeItem(DEVICE_KEY);
  } catch {
    /* private mode: the key lasts until the tab closes */
  }
}

/** Headers for Dovli's AI routes: sign-in, and a key kept on this device (only without accounts). */
export async function aiHeaders(): Promise<Record<string, string>> {
  const token = await auth.accessToken().catch(() => null);
  const h: Record<string, string> = { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const device = usage.keyStorage === "device";
  const d = device ? deviceKey() : null;
  if (d) Object.assign(h, { "x-dovli-ai-provider": d.provider, "x-dovli-ai-model": d.model, "x-dovli-ai-key": d.key });
  else if (device) {
    const m = readDeviceModel();
    if (m) Object.assign(h, { "x-dovli-ai-provider": "groq", "x-dovli-ai-model": m });
  }
  return h;
}

/** Use the Claude Code or Codex on this computer, or (null) go back to the AI set up in Dovli. */
export function setLocalAI(choice: LocalChoice | null) {
  saveChoice(choice);
  set({}, choice);
}

/** One request to an AI route, answered by Dovli's server or by the AI on this computer. */
export async function aiFetch(path: "/api/ai" | "/api/ai/assistant" | "/api/ai/tutor", init: { body: string; signal?: AbortSignal }): Promise<Response> {
  if (view.local) return localFetch(view.local, path, init);
  return fetch(path, { method: "POST", headers: await aiHeaders(), ...init });
}

/** Ask the server which AI is in use, whether it's ready, and how much is left this month. */
export async function refreshUsage() {
  if (typeof window !== "undefined") readLocal();
  try {
    const res = await fetch("/api/ai", { headers: await aiHeaders() });
    const data = await res.json();
    const storage = data.keyStorage === "device" ? "device" : "account";
    // Without accounts the server only sees the key if we sent it; ask again now we know.
    if (storage === "device" && usage.keyStorage !== "device" && deviceKey()) {
      usage = { ...usage, keyStorage: "device" };
      return refreshUsage();
    }
    set({
      available: !!data.available,
      reason: data.reason ?? null,
      limit: data.limit ?? 0,
      month: data.month ?? monthNow(),
      used: data.source === "account" ? data.used : usage.used,
      source: data.source ?? "device",
      provider: data.provider ?? "groq",
      model: data.model ?? null,
      keyHint: data.keyHint ?? null,
      dovliAI: !!data.dovliAI,
      canConnect: !!data.canConnect,
      keyStorage: storage,
      loaded: true,
    });
  } catch {
    set({ available: false, loaded: true });
  }
  return view;
}

export class AIError extends Error {}

export async function runAI(action: AIAction, text: string, opts: { language?: string; instruction?: string; focus?: string } = {}): Promise<string> {
  if (!allowanceLeft()) throw new AIError("You've used this month's Dovli AI allowance. It resets on the 1st, or connect your own key in Settings → AI.");
  const res = await aiFetch("/api/ai", { body: JSON.stringify({ action, text, ...opts }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AIError(data.error ?? "AI is not available right now. Please try again.");
  countUsage(data.own, (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0), data.used, data.limit);
  return String(data.text ?? "").trim();
}

/** Count Dovli AI tokens just spent (people's own keys don't count). */
export function countUsage(own: boolean, spent: number, used?: number, limit?: number) {
  if (own) return;
  usage = { ...usage, used: used ?? usage.used + spent, limit: limit ?? usage.limit };
  if (usage.source === "device") saveLocal();
  set({});
}

/** Stop early when this month's Dovli AI allowance is used up. `u` is useServerAI()'s for what only the server can do. */
export function allowanceLeft(u: AIUsage = view): boolean {
  return !!u.local || usage.provider !== "groq" || !usage.limit || usage.used < usage.limit;
}

/**
 * Connect your own provider. The server tests the key with one tiny request first, so a wrong key
 * is never saved. Leave `key` empty to change only the model of the key already connected.
 */
export async function connectProvider(provider: OwnProviderId, model: string, key: string) {
  const device = usage.keyStorage === "device";
  const old = device ? deviceKey() : null;
  // On a device without accounts, a model change re-checks the key kept here.
  const sendKey = key.trim() || (old?.provider === provider ? old.key : "");
  const res = await fetch("/api/ai/connection", { method: "POST", headers: await aiHeaders(), body: JSON.stringify({ provider, model, key: device ? sendKey : key.trim() }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AIError(data.error ?? "Couldn't connect. Please try again.");
  if (device && sendKey) setDeviceKey({ provider, model: data.model ?? model, key: sendKey });
  setLocalAI(null);
  await refreshUsage();
}

function readDeviceModel(): string | null {
  try {
    return localStorage.getItem(DEVICE_MODEL);
  } catch {
    return null;
  }
}

/** Use Dovli AI on another of its models (it replaces a connected key). */
export async function setDovliModel(model: string) {
  if (usage.keyStorage === "device") {
    try {
      localStorage.setItem(DEVICE_MODEL, model);
    } catch {
      /* private mode */
    }
    setDeviceKey(null);
  }
  const res = await fetch("/api/ai/connection", { method: "POST", headers: await aiHeaders(), body: JSON.stringify({ provider: "groq", model }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AIError(data.error ?? "Couldn't change the model. Please try again.");
  setLocalAI(null);
  await refreshUsage();
}

/** Every model a provider offers right now (OpenRouter and Groq list them live), else Dovli's short list. */
export async function listModels(provider: ProviderId, key = ""): Promise<{ models: (ModelOption & { free?: boolean })[]; live: boolean }> {
  try {
    const res = await fetch("/api/ai/models", { method: "POST", headers: await aiHeaders(), body: JSON.stringify({ provider, key }) });
    const data = await res.json();
    if (res.ok && Array.isArray(data.models)) return { models: data.models, live: !!data.live };
  } catch {
    /* fall back below */
  }
  return { models: PROVIDERS[provider].models, live: false };
}

/** Back to Dovli AI. */
export async function disconnectProvider() {
  if (usage.keyStorage === "device") setDeviceKey(null);
  else {
    const res = await fetch("/api/ai/connection", { method: "DELETE", headers: await aiHeaders() });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new AIError(data.error ?? "Couldn't remove the key. Please try again.");
    }
  }
  setLocalAI(null);
  await refreshUsage();
}

/** "Dovli AI", "Claude (your key)" and so on, for labels. */
export function aiLabel(u: Pick<AIUsage, "provider" | "model" | "local">): string {
  if (u.local) {
    const { name, models } = LOCAL_AI[u.local.app];
    const model = models.find((m) => m.id === u.local?.model)?.label ?? u.local.model;
    return `${name}${model ? ` · ${model}` : ""}, on this computer`;
  }
  if (u.provider === "groq") {
    const m = PROVIDERS.groq.models.find((x) => x.id === u.model);
    return m && m.id !== PROVIDERS.groq.defaultModel ? `Dovli AI · ${m.label}` : "Dovli AI";
  }
  const p = PROVIDERS[u.provider];
  const model = p.models.find((m) => m.id === u.model)?.label ?? u.model ?? p.name;
  return `${model}, your ${p.name} key`;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useAIUsage(): AIUsage {
  return useSyncExternalStore(
    subscribe,
    () => view,
    () => view,
  );
}

/** The AI set up in Dovli, whatever this computer uses: for notes from a link, which the server writes. */
export function useServerAI(): AIUsage {
  return useSyncExternalStore(
    subscribe,
    () => usage,
    () => usage,
  );
}
