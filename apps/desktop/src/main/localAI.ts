import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { LOCAL_AI, LOCAL_AI_EFFORTS, LOCAL_AI_IDS, isLocalAI, isModelName, type LocalAIEffort, type LocalAIId, type LocalAIReply, type LocalAIRequest, type LocalAIStatus } from "@/lib/localAITypes";

// Dovli's AI on the Claude Code or Codex already on this computer.
//
// Dovli never looks for, reads or keeps a key or a sign-in. It finds the installed program, runs it
// for each request, and the program uses its own sign-in. The words go in on stdin and come back as
// lines of JSON on stdout.
//
// Both are coding agents, and what they're given includes page text that may come from anywhere
// (a pasted article can hold instructions). So they run with their tools off, in an empty folder,
// without the person's own settings, hooks, plugins or MCP servers: text in, text out.

const TIMEOUT = 180_000;
const PROGRAM: Record<LocalAIId, string> = { "claude-code": "claude", codex: "codex" };

/* ---------- Finding the programs ---------- */

/** Where installers put them, for when the shell's own PATH can't be read. */
const usualFolders = () => [".local/bin", ".bun/bin", ".volta/bin", ".npm-global/bin"].map((d) => path.join(os.homedir(), d)).concat("/opt/homebrew/bin", "/usr/local/bin");

/**
 * The PATH a terminal has. An app opened from the Dock or Finder gets a bare one, without Homebrew,
 * nvm and the like, so ask the person's shell.
 */
async function shellPath(): Promise<string> {
  const own = process.env.PATH ?? "";
  if (process.platform === "win32") return own;
  const mark = "__DOVLI_PATH__";
  const out = await capture(process.env.SHELL || "/bin/zsh", ["-ilc", `printf '${mark}%s${mark}' "$PATH"`], process.env, 5_000);
  const found = out.stdout.split(mark)[1] ?? "";
  return [...new Set([...found.split(":"), ...own.split(":"), ...usualFolders()])].filter(Boolean).join(":");
}

/** The program's file, or null. On Windows only a real .exe: a .cmd script would need a shell to run it. */
export function findProgram(name: string, PATH: string, platform = process.platform): string | null {
  const win = platform === "win32";
  for (const dir of PATH.split(win ? ";" : ":")) {
    if (!path.isAbsolute(dir)) continue;
    const file = path.join(dir, win ? `${name}.exe` : name);
    try {
      if (!fs.statSync(file).isFile()) continue;
      fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch {
      /* not here */
    }
  }
  return null;
}

/** The programs' environment: ours, the terminal's PATH, and nothing that says we're inside another one. */
function environment(PATH: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH };
  for (const k of ["ELECTRON_RUN_AS_NODE", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"]) delete env[k];
  return env;
}

/** Run something short to its end. Never rejects. */
function capture(file: string, args: string[], env: NodeJS.ProcessEnv, timeout = 15_000): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn(file, args, { env, timeout, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => (stdout += d));
    child.on("error", () => resolve({ code: null, stdout }));
    child.on("close", (code) => resolve({ code, stdout }));
  });
}

/* ---------- Asking them ---------- */

/** Codex features that let it act rather than write. Names it doesn't know are errors, so only its own are turned off. */
const CODEX_OFF = [
  "shell_tool", "unified_exec", "code_mode", "code_mode_host", "view_image", "apps", "plugins", "hooks", "goals", "browser_use", "browser_use_external",
  "in_app_browser", "computer_use", "multi_agent", "multi_agent_v2", "image_generation", "sleep_tool", "tool_suggest",
];

/** From `codex features list`: the ones to turn off, or null when this Codex can't have its shell turned off. */
export function codexOff(list: string): string[] | null {
  const known = new Set(list.split("\n").map((l) => l.trim().split(/\s+/)[0]));
  return known.has("shell_tool") ? CODEX_OFF.filter((f) => known.has(f)) : null;
}

export function claudeArgs(model: string | null, systemFile: string): string[] {
  return [
    "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    "--tools", "", "--strict-mcp-config", "--safe-mode", "--disable-slash-commands", "--no-session-persistence",
    "--system-prompt-file", systemFile,
    ...(model ? ["--model", model] : []),
  ];
}

export function codexArgs(model: string | null, systemFile: string, folder: string, off: string[], effort: LocalAIEffort = "low"): string[] {
  return [
    "exec", "--json", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules", "--color", "never",
    "-s", "read-only", "-C", folder,
    ...off.flatMap((f) => ["--disable", f]),
    // JSON strings are TOML strings too.
    ...["approval_policy=\"never\"", "web_search=\"disabled\"", `model_reasoning_effort="${effort}"`, `model_instructions_file=${JSON.stringify(systemFile)}`].flatMap((c) => ["-c", c]),
    ...(model ? ["-m", model] : []),
    "-",
  ];
}

/** What one line of a program's output means. `text` is a new piece; `final` is the whole answer. */
export interface LineMeaning {
  text?: string;
  final?: string;
  tokens?: number;
  error?: string;
}

const parse = (line: string): any => {
  try {
    return JSON.parse(line);
  } catch {
    return null; // a warning in plain words
  }
};

export function readClaudeLine(line: string): LineMeaning {
  const ev = parse(line);
  if (ev?.type === "stream_event" && ev.event?.type === "content_block_delta" && ev.event.delta?.type === "text_delta") return { text: String(ev.event.delta.text ?? "") };
  if (ev?.type !== "result") return {};
  const said = String(ev.result ?? "");
  if (ev.is_error || typeof ev.result !== "string") return { error: said || "It stopped without an answer." };
  const u = ev.usage ?? {};
  return { final: said, tokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0) };
}

export function readCodexLine(line: string): LineMeaning {
  const ev = parse(line);
  // "commentary" is Codex talking about what it's doing, not the answer.
  if (ev?.type === "item.completed" && ev.item?.type === "agent_message" && ev.item.phase !== "commentary") {
    const text = String(ev.item.text ?? "");
    return { text, final: text };
  }
  if (ev?.type === "turn.completed") return { tokens: (ev.usage?.input_tokens ?? 0) + (ev.usage?.output_tokens ?? 0) };
  if (ev?.type === "turn.failed") return { error: String(ev.error?.message ?? "It stopped without an answer.") };
  return {};
}

/** A failure in words for the person. */
export function explain(app: LocalAIId, said: string): string {
  const { name, signIn } = LOCAL_AI[app];
  if (/not logged in|\/login|log ?in again|unauthori[sz]ed|\b401\b|authenticat/i.test(said)) return `${name} is signed out. Run “${signIn}” in a terminal, then try again.`;
  if (/unknown option|unexpected argument|unknown feature|unknown configuration/i.test(said)) return `This version of ${name} doesn't work with Dovli. Update ${name} and try again.`;
  const words = said.trim().replace(/\s+/g, " ").slice(0, 300);
  return words ? `${name} says: ${words}` : `${name} couldn't finish that. Please try again.`;
}

/* ---------- The service ---------- */

export function createLocalAI({ findPath = shellPath, timeoutMs = TIMEOUT }: { findPath?: () => Promise<string>; timeoutMs?: number } = {}) {
  let PATH: Promise<string> | null = null;
  const running = new Map<string, ChildProcess>();
  const cancelled = new Set<string>();

  async function locate(app: LocalAIId) {
    const p = await (PATH ??= findPath());
    return { file: findProgram(PROGRAM[app], p), env: environment(p) };
  }

  async function check(app: LocalAIId): Promise<LocalAIStatus> {
    const { file, env } = await locate(app);
    if (!file) return "missing";
    // Each program says itself whether it's signed in; Dovli doesn't look at how.
    if (app === "codex") return (await capture(file, ["login", "status"], env)).code === 0 ? "ready" : "signed-out";
    const { stdout } = await capture(file, ["auth", "status", "--json"], env);
    return parse(stdout)?.loggedIn === true ? "ready" : "signed-out";
  }

  function ask(id: string, app: LocalAIId, file: string, args: string[], env: NodeJS.ProcessEnv, cwd: string, prompt: string, onText: (t: string) => void): Promise<LocalAIReply> {
    return new Promise((resolve) => {
      const child = spawn(file, args, { cwd, env, stdio: "pipe", windowsHide: true });
      running.set(id, child);
      const read = app === "codex" ? readCodexLine : readClaudeLine;
      let final: string | null = null;
      let tokens = 0;
      let error = "";
      let stderr = "";
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        child.kill();
      }, timeoutMs);
      const line = (l: string) => {
        const m = read(l);
        if (m.text) onText(m.text);
        if (m.final !== undefined) final = m.final;
        if (m.tokens) tokens = m.tokens;
        if (m.error) error = m.error;
      };
      const decoder = new StringDecoder("utf8");
      let buf = "";
      child.stdout.on("data", (d: Buffer) => {
        const lines = (buf + decoder.write(d)).split("\n");
        buf = lines.pop() ?? "";
        lines.forEach(line);
      });
      child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d).slice(-2_000)));
      child.stdin.on("error", () => {}); // it stopped before reading everything; "close" says why
      const end = (reply: LocalAIReply) => {
        clearTimeout(timer);
        running.delete(id);
        resolve(reply);
      };
      child.on("error", () => end({ error: `Couldn't start ${LOCAL_AI[app].name}. Please try again.` }));
      child.on("close", () => {
        line(buf);
        if (late) end({ error: `${LOCAL_AI[app].name} took too long to answer. Please try again.` });
        else if (error || !final?.trim()) end({ error: explain(app, error || stderr) });
        else end({ text: final.trim(), tokens });
      });
      child.stdin.end(prompt);
    });
  }

  return {
    /** Look again each time: the person may have just installed it or signed in. */
    async status(): Promise<Record<LocalAIId, LocalAIStatus>> {
      PATH = null;
      const all = await Promise.all(LOCAL_AI_IDS.map(async (id) => [id, await check(id)] as const));
      return Object.fromEntries(all) as Record<LocalAIId, LocalAIStatus>;
    },

    async run(id: string, request: LocalAIRequest, onText: (text: string) => void): Promise<LocalAIReply> {
      const { app, model, system, prompt, effort } = request;
      const { file, env } = await locate(app);
      if (!file) return { error: `${LOCAL_AI[app].name} isn't on this computer any more. Choose another AI in Settings → AI.` };
      const folder = await fs.promises.mkdtemp(path.join(os.tmpdir(), "dovli-ai-"));
      try {
        const systemFile = path.join(folder, "instructions.md");
        await fs.promises.writeFile(systemFile, system, { mode: 0o600 });
        let args = claudeArgs(model, systemFile);
        if (app === "codex") {
          const off = codexOff((await capture(file, ["features", "list"], env)).stdout);
          if (!off) return { error: explain(app, "unknown feature") };
          args = codexArgs(model, systemFile, folder, off, effort);
        }
        if (cancelled.has(id)) return { error: "Stopped." };
        return await ask(id, app, file, args, env, folder, prompt, onText);
      } finally {
        cancelled.delete(id);
        await fs.promises.rm(folder, { recursive: true, force: true }).catch(() => {});
      }
    },

    cancel(id: string) {
      const child = running.get(id);
      if (child) child.kill();
      else cancelled.add(id);
    },

    stopAll() {
      for (const child of running.values()) child.kill();
    },
  };
}

/** A request from the window, checked: only these values ever reach a program's command line. */
export function parseLocalRequest(v: any): LocalAIRequest | null {
  if (!v || !isLocalAI(v.app) || typeof v.system !== "string" || typeof v.prompt !== "string") return null;
  const app: LocalAIId = v.app;
  if (v.model !== null && !LOCAL_AI[app].models.some((m) => m.id === v.model) && !isModelName(v.model)) return null;
  if (v.effort !== undefined && !LOCAL_AI_EFFORTS.includes(v.effort)) return null;
  return { app, model: v.model, system: v.system, prompt: v.prompt, ...(app === "codex" && v.effort ? { effort: v.effort } : {}) };
}
