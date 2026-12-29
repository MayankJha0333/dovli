// The AI apps already on this computer that the desktop app can use: what the window and the app's
// main process (apps/desktop/src/main/localAI.ts) say to each other about them.

export type LocalAIId = "claude-code" | "codex";

export interface LocalAIInfo {
  id: LocalAIId;
  name: string;
  blurb: string;
  /** Where to get it. */
  installUrl: string;
  /** What to type in a terminal to sign in. */
  signIn: string;
  /** Models to choose from. None: the app's own default is used. */
  models: { id: string; label: string }[];
  defaultModel: string | null;
}

export const LOCAL_AI: Record<LocalAIId, LocalAIInfo> = {
  "claude-code": {
    id: "claude-code",
    name: "Claude Code",
    blurb: "The Claude Code on this computer, with its own sign-in. No key to paste.",
    installUrl: "https://code.claude.com/docs/en/setup",
    signIn: "claude auth login",
    models: [
      { id: "haiku", label: "Haiku" },
      { id: "sonnet", label: "Sonnet" },
      { id: "opus", label: "Opus" },
    ],
    defaultModel: "sonnet",
  },
  codex: {
    id: "codex",
    name: "Codex",
    blurb: "OpenAI's Codex on this computer, with its own sign-in. No key to paste.",
    installUrl: "https://developers.openai.com/codex/cli",
    signIn: "codex login",
    models: [],
    defaultModel: null,
  },
};

export const LOCAL_AI_IDS = Object.keys(LOCAL_AI) as LocalAIId[];
export const isLocalAI = (v: unknown): v is LocalAIId => LOCAL_AI_IDS.includes(v as LocalAIId);

/** "missing": not on this computer. "signed-out": there, but it has no sign-in of its own yet. */
export type LocalAIStatus = "missing" | "signed-out" | "ready";

/** How hard Codex thinks before it answers: quicker, or more careful. */
export type LocalAIEffort = "low" | "medium" | "high";
export const LOCAL_AI_EFFORTS: LocalAIEffort[] = ["low", "medium", "high"];

/**
 * A model name as the program itself takes it (its --model / -m option). The listed ones are
 * always fine; any other must look like a model name, since it goes on a command line.
 */
export const isModelName = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._:\-\[\]]{0,79}$/.test(v);

export interface LocalAIRequest {
  app: LocalAIId;
  model: string | null;
  /** Codex only. Missing: "low", the quickest. */
  effort?: LocalAIEffort;
  system: string;
  prompt: string;
}

/** Errors can't cross to the window cleanly (Electron rewords them), so a run answers with this. */
export type LocalAIReply = { text: string; tokens: number } | { error: string };
