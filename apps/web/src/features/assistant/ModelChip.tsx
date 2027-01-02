// Which AI is answering, in the header of the assistant (beside a note and beside a whiteboard).
// On the web it is a plain label. In the desktop app it is a menu: switch between the AI set up in
// Dovli and the Claude Code or Codex on this computer, and pick the model, without leaving the chat.

import { useEffect, useState } from "react";
import { Icon, MenuCheckboxItem, MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger, toast } from "@dovli/ui";
import { aiLabel, setLocalAI, useAIUsage } from "@/lib/ai";
import { desktop } from "@/lib/desktop";
import { LOCAL_AI, LOCAL_AI_IDS, type LocalAIEffort, type LocalAIId, type LocalAIStatus } from "@/lib/localAITypes";
import { ui } from "@/lib/ui";

const EFFORTS: { id: LocalAIEffort; label: string }[] = [
  { id: "low", label: "Quick thinking" },
  { id: "medium", label: "Medium thinking" },
  { id: "high", label: "Deep thinking" },
];

/** Short enough for the header: "Claude Code · Sonnet", "Codex", "Dovli AI". */
function shortLabel(u: ReturnType<typeof useAIUsage>): string {
  if (!u.local) return u.loaded && u.available ? aiLabel(u) : "";
  const info = LOCAL_AI[u.local.app];
  const model = info.models.find((m) => m.id === u.local?.model)?.label ?? u.local.model;
  return `${info.name}${model ? ` · ${model}` : ""}`;
}

export function ModelChip() {
  const usage = useAIUsage();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Record<LocalAIId, LocalAIStatus> | null>(null);
  // Looked up when the menu opens: a program may have been installed or signed in since.
  useEffect(() => {
    if (!open || !desktop?.localAI) return;
    let on = true;
    desktop.localAI
      .status()
      .then((s) => on && setStatus(s))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [open]);

  const label = shortLabel(usage);
  if (!desktop?.localAI) return label ? <span className="truncate before:mr-1 before:content-['·']">{label}</span> : null;

  const local = usage.local;
  const use = (app: LocalAIId, model: string | null, effort?: LocalAIEffort) => {
    setLocalAI({ app, model, ...(app === "codex" && (effort ?? local?.effort) ? { effort: effort ?? local?.effort } : {}) });
    if (local?.app !== app) toast(`Using ${LOCAL_AI[app].name}`);
  };

  return (
    <MenuRoot open={open} onOpenChange={setOpen}>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label={`Answering with ${label || "no AI yet"}. Change`}
          className="flex h-5 min-w-0 items-center gap-1 rounded-full px-1.5 text-xs font-medium text-ink-3 transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent data-[state=open]:bg-hover data-[state=open]:text-ink"
        >
          <span className={`size-1.5 flex-none rounded-full ${local ? "bg-ok" : "bg-accent"}`} aria-hidden="true" />
          <span className="truncate">{label || "Choose an AI"}</span>
          <Icon name="chevronDown" size={11} className="flex-none" />
        </button>
      </MenuTrigger>
      <MenuContent align="start" side="bottom" className="w-64">
        <MenuLabel>Answer with</MenuLabel>
        <MenuCheckboxItem checked={!local} onCheckedChange={() => local && (setLocalAI(null), toast("Using the AI set up in Dovli"))}>
          The AI set up in Dovli
        </MenuCheckboxItem>
        {LOCAL_AI_IDS.map((id) => {
          const info = LOCAL_AI[id];
          const state = status?.[id];
          const ready = state === "ready" || (local?.app === id && !status);
          const listed = info.models.some((m) => m.id === local?.model);
          return (
            <div key={id}>
              <MenuSeparator />
              <MenuLabel>{info.name} on this computer</MenuLabel>
              {!ready ? (
                <MenuItem disabled>{!status ? "Checking…" : state === "missing" ? "Not installed" : state === "signed-out" ? `Signed out. Run “${info.signIn}”` : "Couldn't check"}</MenuItem>
              ) : info.models.length ? (
                <>
                  {info.models.map((m) => (
                    <MenuCheckboxItem key={m.id} checked={local?.app === id && local.model === m.id} onCheckedChange={() => use(id, m.id)}>
                      {m.label}
                    </MenuCheckboxItem>
                  ))}
                  {local?.app === id && local.model && !listed && <MenuCheckboxItem checked>{local.model}</MenuCheckboxItem>}
                </>
              ) : (
                <>
                  <MenuCheckboxItem checked={local?.app === id} onCheckedChange={() => use(id, local?.app === id ? local.model : info.defaultModel)}>
                    {local?.app === id && local.model ? local.model : `${info.name}'s default model`}
                  </MenuCheckboxItem>
                  {local?.app === id &&
                    EFFORTS.map((e) => (
                      <MenuCheckboxItem key={e.id} checked={(local.effort ?? "low") === e.id} onCheckedChange={() => use(id, local.model, e.id)}>
                        {e.label}
                      </MenuCheckboxItem>
                    ))}
                </>
              )}
            </div>
          );
        })}
        <MenuSeparator />
        <MenuItem icon="settings" onSelect={() => ui.set({ settings: "ai" })}>
          More AI options…
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
}
