// The cards under an answer: the changes it makes (or suggests), and a document review. Both show
// what will change before it does, what did, and what was left alone.

import { useEffect, useState, type ReactNode } from "react";
import { Button, Icon, IconButton, cn, modKey, type IconName } from "@dovli/ui";
import { assistant, revealBlock, type Turn } from "@/lib/assistant";
import { REVIEWS, changeTargets, describeChange, plainPreview, type Change, type ChangeKind, type Finding, type Severity } from "@/lib/assistantCore";
import { blockWords, changedWords, plural, type Part } from "@/lib/assistantView";
import { useStore } from "@/lib/store";
import { isBoard, isContent } from "@/lib/workspaceCore";

const KIND: Record<ChangeKind, { icon: IconName; tone: string }> = {
  add: { icon: "plus", tone: "text-ok" },
  edit: { icon: "pencil", tone: "text-accent" },
  remove: { icon: "trash", tone: "text-danger" },
  move: { icon: "move", tone: "text-ink-3" },
  restructure: { icon: "outline", tone: "text-accent" },
  title: { icon: "textSize", tone: "text-accent" },
  page: { icon: "pagePlus", tone: "text-ok" },
  flowchart: { icon: "board", tone: "text-ok" },
  look: { icon: "palette", tone: "text-accent" },
  favourite: { icon: "star", tone: "text-accent" },
  open: { icon: "open", tone: "text-ink-3" },
  shape: { icon: "shape", tone: "text-accent" },
  connect: { icon: "connect", tone: "text-accent" },
};

const CARD = "mt-3 overflow-clip rounded-[14px] bg-panel shadow-sm";
/** The buttons stay in reach at the foot of the panel while a long card scrolls past. */
const FOOT = "sticky -bottom-4 flex flex-wrap items-center gap-2 border-t border-line bg-raised p-2.5 [backdrop-filter:var(--d-filter-raised,none)]";

function Tick({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        // Bigger to press than it looks.
        "relative mt-px grid size-[18px] flex-none place-items-center rounded-[6px] transition-colors after:absolute after:-inset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        on ? "bg-accent text-accent-ink" : "text-transparent shadow-[inset_0_0_0_1.5px_var(--d-line-strong)]",
      )}
    >
      <Icon name="check" size={12} />
    </button>
  );
}

const Eye = ({ onClick }: { onClick: () => void }) => (
  <IconButton
    icon="eye"
    label="Show in the page"
    size="sm"
    className="-my-1 -mr-1.5 opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100"
    onClick={onClick}
  />
);

/* ---------------------------------------------------------------- before and after */

function Line({ sign, parts, children }: { sign: "−" | "+"; parts?: Part[]; children?: string }) {
  const gone = sign === "−";
  return (
    <span className="flex gap-2">
      <span aria-hidden="true" className={cn("w-2 flex-none text-center font-semibold", gone ? "text-danger" : "text-ok")}>
        {sign}
      </span>
      <span className={cn("line-clamp-3 min-w-0 flex-1 break-words", gone ? "text-ink-3" : "text-ink")}>
        <span className="sr-only">{gone ? "Before: " : "After: "}</span>
        {parts
          ? parts.map((p, i) =>
              !p.changed ? (
                <span key={i}>{p.text}</span>
              ) : gone ? (
                <del key={i} className="rounded-[3px] bg-danger-soft text-danger decoration-1">
                  {p.text}
                </del>
              ) : (
                <ins key={i} className="rounded-[3px] bg-accent-soft font-medium no-underline">
                  {p.text}
                </ins>
              ),
            )
          : children}
      </span>
    </span>
  );
}

/** `indent` lines it up under a change's words, past its icon. */
const Box = ({ children, indent = "" }: { children: ReactNode; indent?: string }) => <span className={cn(indent, "mt-1.5 flex flex-col gap-0.5 rounded-[8px] bg-well px-2 py-1.5 text-xs leading-relaxed")}>{children}</span>;

function Diff({ before, after, indent }: { before: string; after: string; indent?: string }) {
  const d = changedWords(before, after);
  return (
    <Box indent={indent}>
      <Line sign="−" parts={d.before} />
      <Line sign="+" parts={d.after} />
    </Box>
  );
}

const IN = "ml-[22px]";

/** What a change will take out and put in, read from the page as it is now. Only while it still waits. */
function ChangePreview({ change, turn, preview }: { change: Change; turn: Turn; preview?: string }) {
  const page = useStore((s) => (s.route.name === "page" ? s.pages[s.route.id] : undefined));
  const here = turn.status === "pending" && !("page" in change && change.page) ? page : undefined;
  const old = here ? changeTargets(change, turn.ids ?? []).map((id) => blockWords(here.blocks, id)) : [];
  if (change.op === "replace_text") return <Diff indent={IN} before={change.find} after={change.replace} />;
  if (change.op === "update" && old[0]) {
    const next = plainPreview(change.markdown, 400);
    if (next && next !== old[0]) return <Diff indent={IN} before={old[0]} after={next} />;
  }
  if (change.op === "set_title" && here?.title) return <Diff indent={IN} before={here.title} after={change.title} />;
  if (change.op === "delete" && old.some(Boolean))
    return (
      <Box indent={IN}>
        {old.filter(Boolean).map((t, i) => (
          <Line key={i} sign="−">
            {t}
          </Line>
        ))}
      </Box>
    );
  if (!preview) return null;
  return change.op === "insert" || change.op === "create_page" ? (
    <Box indent={IN}>
      <Line sign="+">{preview}</Line>
    </Box>
  ) : (
    <span className="ml-[22px] mt-0.5 line-clamp-2 text-xs leading-snug text-ink-3">{preview}</span>
  );
}

/* ---------------------------------------------------------------- what happened */

/** What was done, and separately what was left alone and why. */
function Outcome({ turn }: { turn: Turn }) {
  if (turn.status === "pending" || !(turn.done?.length || turn.skipped?.length)) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-line px-3.5 py-2.5 text-xs">
      {!!turn.done?.length && (
        <ul className={cn("m-0 flex list-none flex-col gap-1 p-0", turn.status === "undone" ? "text-ink-3 line-through" : "text-ink-2")}>
          {turn.done.map((t, i) => (
            <li key={i} className="flex items-start gap-2">
              <Icon name="check" size={12} className="mt-1 flex-none text-ok" />
              <span className="min-w-0 break-words">{t}</span>
            </li>
          ))}
        </ul>
      )}
      {!!turn.skipped?.length && (
        <div className="-mx-1 rounded-[8px] bg-well px-2.5 py-2">
          <p className="m-0 flex items-center gap-1.5 font-semibold text-ink">
            <Icon name="alert" size={12} className="flex-none text-warn" />
            Left as it was
          </p>
          <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0 pl-[18px] text-ink-2">
            {turn.skipped.map((t, i) => (
              <li key={i} className="break-words">
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const STATUS: Partial<Record<NonNullable<Turn["status"]>, { icon: IconName; text: string; tone: string }>> = {
  applied: { icon: "check", text: "Applied", tone: "text-ok" },
  undone: { icon: "restore", text: "Undone", tone: "text-ink-3" },
  discarded: { icon: "close", text: "Not applied", tone: "text-ink-3" },
};

function Status({ turn }: { turn: Turn }) {
  const s = turn.status && STATUS[turn.status];
  if (!s) return null;
  return (
    <span className={cn("flex h-6 flex-none items-center gap-1 rounded-full bg-well px-2 text-xs font-semibold", s.tone)}>
      <Icon name={s.icon} size={12} />
      {s.text}
    </span>
  );
}

/* ---------------------------------------------------------------- the changes card */

/** While the AI is still writing its changes: one placeholder row per change so far. */
export function PreparingCard({ count, review = false }: { count: number; review?: boolean }) {
  return (
    <div className={CARD} role="status">
      <p className="m-0 px-3.5 py-2.5 text-sm font-semibold text-ink">{review ? `Reviewing… ${plural(count, "finding")} so far` : `Writing ${plural(count, "change")}…`}</p>
      <div className="flex flex-col divide-y divide-line border-t border-line" aria-hidden="true">
        {Array.from({ length: Math.min(count, 4) }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 px-3.5 py-3">
            <span className="bchat-shimmer h-2.5 rounded-full" style={{ width: `${72 - i * 11}%` }} />
            <span className="bchat-shimmer h-2.5 rounded-full" style={{ width: `${91 - i * 8}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChangesCard({ turn }: { turn: Turn }) {
  const changes = turn.changes ?? [];
  const pending = turn.status === "pending";
  const off = new Set(turn.off ?? []);
  const chosen = changes.length - off.size;
  const [open, setOpen] = useState(pending);
  useEffect(() => setOpen(pending), [pending]);
  const canUndo = turn.status === "applied" && assistant.canUndo(turn.id);
  const title = turn.status === "applied" ? "Changes made" : turn.status === "undone" ? "Changes undone" : "Suggested changes";

  return (
    <div className={CARD}>
      <button
        type="button"
        onClick={() => !pending && setOpen((o) => !o)}
        aria-expanded={open}
        disabled={pending}
        className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left enabled:hover:bg-hover focus-visible:ring-inset"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold text-ink">{title}</span>
          <span className="text-xs tabular-nums text-ink-3">
            {!pending ? plural(changes.length, "change") : chosen === changes.length ? `${plural(changes.length, "change")} to check` : `${chosen} of ${changes.length} chosen`}
          </span>
        </span>
        <Status turn={turn} />
        {!pending && <Icon name="chevronDown" size={14} className={cn("flex-none text-ink-3 transition-transform", open && "rotate-180")} />}
      </button>

      {pending && turn.waits && (
        <div className="mx-2 mb-2 flex gap-2 rounded-[8px] bg-well px-2.5 py-2 text-xs leading-snug text-ink">
          <Icon name="lock" size={13} className="mt-px flex-none text-warn" />
          <div className="min-w-0 flex-1">
            <p className="m-0">{turn.waits}</p>
            {/* In full: what's at the end of an address can be the part that matters. */}
            {!!turn.loads?.length && (
              <ul aria-label="Web addresses" className="m-0 mt-1.5 flex max-h-20 list-none flex-col gap-1 overflow-y-auto p-0 text-ink-2">
                {turn.loads.map((url) => (
                  <li key={url} className="break-all">
                    {url}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {open && (
        <ul className="m-0 flex list-none flex-col divide-y divide-line border-t border-line p-0">
          {changes.map((c, i) => {
            const d = describeChange(c, turn.refs);
            const k = KIND[d.kind];
            const on = !off.has(i);
            const target = changeTargets(c, turn.ids ?? [])[0];
            return (
              <li key={i} className={cn("group/row flex items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-hover", !on && "opacity-50")}>
                {pending && <Tick on={on} label={`Include: ${d.label}`} onToggle={() => assistant.toggleChange(turn.id, i)} />}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-start gap-2">
                    <Icon name={k.icon} size={14} className={cn("mt-[3px] flex-none", k.tone)} />
                    <span className="min-w-0 break-words text-sm font-medium leading-snug text-ink">{d.label}</span>
                  </span>
                  <ChangePreview change={c} turn={turn} preview={d.preview} />
                </span>
                {target && <Eye onClick={() => revealBlock(target)} />}
              </li>
            );
          })}
        </ul>
      )}

      <Outcome turn={turn} />

      {pending && (
        <div className={FOOT}>
          <Button variant="accent" icon="check" disabled={!chosen} onClick={() => assistant.apply(turn.id)} className="flex-1">
            {chosen === changes.length ? (changes.length > 1 ? "Apply all" : "Apply") : `Apply ${chosen}`}
          </Button>
          <Button variant="ghost" onClick={() => assistant.discard(turn.id)}>
            Discard
          </Button>
        </div>
      )}
      {canUndo && (
        <div className="flex items-center gap-2.5 border-t border-line p-2.5">
          <Button size="sm" variant="secondary" icon="restore" onClick={() => assistant.undo(turn.id)}>
            Undo
          </Button>
          {/* ⌘Z only covers what was written or drawn right here, not other pages or the app. */}
          {changes.every((c) => (isContent(c) || isBoard(c)) && !c.page) && (
            <span className="text-xs text-ink-3">
              or {modKey()}Z {changes.every(isBoard) ? "on the board" : "in the page"}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- the review card */

const SEVERITY: Record<Severity, { label: string; dot: string }> = {
  high: { label: "Must fix", dot: "bg-danger" },
  medium: { label: "Should fix", dot: "bg-warn" },
  low: { label: "Polish", dot: "bg-ink-4" },
};
const ORDER: Severity[] = ["high", "medium", "low"];

/** What a finding's fix will do, shown under it: old words → new words, or what gets added or moved. */
function FixPreview({ change, quote }: { change?: Change; quote?: string }) {
  if (change?.op === "replace_text") return <Diff before={change.find} after={change.replace} />;
  if (change) {
    const d = describeChange(change);
    return (
      <Box>
        <span className="font-medium text-ink">{d.label}</span>
        {d.preview && <span className="line-clamp-3 text-ink-2">{d.preview}</span>}
      </Box>
    );
  }
  return quote ? (
    <Box>
      <span className="line-clamp-2 italic text-ink-3">“{quote}”</span>
    </Box>
  ) : null;
}

function FindingRow({ turn, finding }: { turn: Turn; finding: Finding }) {
  const pending = turn.status === "pending";
  const change = finding.change !== undefined ? turn.changes?.[finding.change] : undefined;
  const on = finding.change === undefined || !turn.off?.includes(finding.change);
  const show = () => {
    const id = (change && changeTargets(change, turn.ids ?? [])[0]) || (finding.quote ? assistant.findQuote(finding.quote) : null);
    if (id) revealBlock(id);
  };
  return (
    <li className={cn("group/row flex items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-hover", !on && "opacity-50")}>
      {pending && change ? (
        <Tick on={on} label={`Apply the fix: ${finding.title}`} onToggle={() => assistant.toggleChange(turn.id, finding.change!)} />
      ) : (
        <span aria-hidden="true" className="grid size-[18px] flex-none place-items-center">
          <span className={cn("size-1.5 rounded-full", SEVERITY[finding.severity].dot)} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium leading-snug text-ink">{finding.title}</span>
          {!change && <span className="rounded-full bg-well px-1.5 text-2xs font-semibold text-ink-3">Your call</span>}
        </span>
        {finding.why && <span className="mt-0.5 text-xs leading-snug text-ink-3">{finding.why}</span>}
        <FixPreview change={change} quote={finding.quote} />
      </span>
      <Eye onClick={show} />
    </li>
  );
}

export function ReviewCard({ turn }: { turn: Turn }) {
  const review = turn.review!;
  const pending = turn.status === "pending";
  const fixes = turn.changes?.length ?? 0;
  const chosen = fixes - (turn.off?.length ?? 0);
  const score = review.score;
  const [tone, fill] = score === undefined ? ["", ""] : score >= 8 ? ["text-ok", "bg-ok"] : score >= 5 ? ["text-warn", "bg-warn"] : ["text-danger", "bg-danger"];
  const canUndo = turn.status === "applied" && assistant.canUndo(turn.id);
  const groups = ORDER.map((s) => [s, review.findings.filter((f) => f.severity === s)] as const).filter(([, list]) => list.length);

  return (
    <div className={CARD}>
      <div className="px-3.5 py-3">
        <div className="flex items-center gap-3">
          {score !== undefined && (
            <span role="img" aria-label={`Score ${score} out of 10`} className={cn("flex flex-none items-baseline tabular-nums", tone)}>
              <span className="text-3xl font-bold leading-none tracking-tight">{score}</span>
              <span className="text-xs font-semibold text-ink-3">/10</span>
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold text-ink">{REVIEWS[review.focus]?.label ?? "Review"}</span>
            <span className="text-xs text-ink-3">
              {groups.length ? groups.map(([s, list]) => `${list.length} ${SEVERITY[s].label.toLowerCase()}`).join(" · ") : "Nothing important to fix"}
            </span>
          </span>
          <Status turn={turn} />
        </div>
        {score !== undefined && (
          <div aria-hidden="true" className="mt-2.5 flex gap-[3px]">
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} className={cn("h-1 flex-1 rounded-full", i < score ? fill : "bg-well")} />
            ))}
          </div>
        )}
      </div>

      {groups.map(([sev, list]) => (
        <section key={sev} className="border-t border-line">
          <h3 className="label-text m-0 flex items-center gap-2 px-3.5 pb-0.5 pt-2.5">
            <span aria-hidden="true" className={cn("size-2 rounded-full", SEVERITY[sev].dot)} />
            {SEVERITY[sev].label}
          </h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {list.map((f, i) => (
              <FindingRow key={`${sev}${i}`} turn={turn} finding={f} />
            ))}
          </ul>
        </section>
      ))}

      <Outcome turn={turn} />

      {(canUndo || review.findings.length > 0) && (
        <div className="flex items-center gap-2 border-t border-line p-2.5">
          {canUndo && (
            <Button size="sm" variant="secondary" icon="restore" onClick={() => assistant.undo(turn.id)}>
              Undo
            </Button>
          )}
          {review.findings.length > 0 && (
            <Button size="sm" variant="ghost" icon="arrowDown" className="ml-auto" onClick={() => assistant.keepReviewNote(turn.id)}>
              Save as note
            </Button>
          )}
        </div>
      )}
      {pending && (
        <div className={FOOT}>
          <Button variant="accent" icon="check" disabled={!chosen} onClick={() => assistant.apply(turn.id)} className="flex-1">
            {chosen === fixes ? `Apply ${plural(fixes, "fix", "fixes")}` : `Apply ${chosen} of ${fixes}`}
          </Button>
          <Button variant="ghost" onClick={() => assistant.discard(turn.id)}>
            Skip fixes
          </Button>
        </div>
      )}
    </div>
  );
}
