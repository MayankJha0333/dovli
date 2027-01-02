// Draws a tutor lesson step on the open whiteboard. tutorLayout.ts has already decided where
// everything goes; this turns that into real Excalidraw shapes and adds them a few at a time, so
// the step appears to be drawn while the mascot talks. One ⌘Z takes a whole step back.

import { CaptureUpdateAction, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { Painter } from "@/lib/tutor";
import { boardText } from "@/lib/tutorCore";
import { FONT, estimate, layoutSection, nextOrigin, type Measure } from "@/lib/tutorLayout";

// 2 is the plain font that diagrams drawn from Mermaid use.
const FAMILY: Record<number, string> = { [FONT.hand]: "Excalifont", [FONT.sans]: "Nunito", 2: "Helvetica" };
const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Measure text with the board's own fonts, so lines break where the board will break them. */
export async function realMeasure(): Promise<Measure> {
  try {
    await Promise.race([
      Promise.all(Object.values(FAMILY).map((f) => document.fonts.load(`20px ${f}`))),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return estimate;
    const ready = (f?: string) => !!f && document.fonts.check(`20px ${f}`);
    return (text, size, font) => {
      if (!ready(FAMILY[font])) return estimate(text, size, font);
      ctx.font = `${size}px ${FAMILY[font]}`;
      return ctx.measureText(text).width;
    };
  } catch {
    return estimate;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = () => `t${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36).slice(-3)}`;

/**
 * Move the view so a step sits in the clear part of the board: under the toolbar, above the
 * tutor's panel. It is shown as large as fits, but never so small the writing can't be read: a
 * very tall step starts at its top, and the rest is a scroll away.
 */
async function glide(api: any, box: { x: number; y: number; width: number; height: number }, calm: boolean) {
  const from = api.getAppState();
  const small = from.width < 730;
  // With the chat beside the board (wide windows) nothing sits over the bottom of it.
  const beside = !!document.querySelector("[data-board-chat]");
  // In a narrow frame the drawing tools sit lower, over the top of the board.
  const pad = { top: small ? (beside ? 128 : 70) : 78, bottom: beside ? 92 : small ? 300 : 232, side: small ? 16 : 40 };
  const roomW = Math.max(160, from.width - pad.side * 2);
  const roomH = Math.max(140, from.height - pad.top - pad.bottom);
  const zoom = Math.min(1, Math.max(small ? 0.45 : 0.6, Math.min(roomW / box.width, roomH / box.height)));
  const to = {
    zoom,
    scrollX: (pad.side + Math.max(0, (roomW - box.width * zoom) / 2)) / zoom - box.x,
    scrollY: (pad.top + Math.max(0, (roomH - box.height * zoom) / 2)) / zoom - box.y,
  };
  const set = (t: number) => {
    const mix = (a: number, b: number) => a + (b - a) * t;
    api.updateScene({
      appState: { zoom: { value: mix(from.zoom.value, to.zoom) }, scrollX: mix(from.scrollX, to.scrollX), scrollY: mix(from.scrollY, to.scrollY) },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  };
  if (calm) return set(1);
  const start = performance.now();
  const time = 460;
  await new Promise<void>((done) => {
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / time);
      set(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2); // ease in, ease out
      if (t < 1) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  });
}

/** Tie each diagram arrow to the two boxes it joins, so it follows when a box is moved. */
function tie(made: any[]): any[] {
  const arrows = made.filter((e) => e.type === "arrow" && e.customData?.link);
  if (!arrows.length) return made;
  const ends = new Map<string, { id: string; type: "arrow" }[]>();
  const note = (box: string, arrow: string) => ends.set(box, [...(ends.get(box) ?? []), { id: arrow, type: "arrow" }]);
  const ids = new Set(made.map((e) => e.id));
  for (const a of arrows) {
    if (ids.has(a.customData.link.from)) note(a.customData.link.from, a.id);
    if (ids.has(a.customData.link.to)) note(a.customData.link.to, a.id);
  }
  const bind = (id: string) => (ids.has(id) ? { elementId: id, focus: 0, gap: 7, fixedPoint: null } : null);
  return made.map((e) => {
    if (e.type === "arrow" && e.customData?.link) return { ...e, startBinding: bind(e.customData.link.from), endBinding: bind(e.customData.link.to) };
    const mine = ends.get(e.id);
    return mine ? { ...e, boundElements: [...(e.boundElements ?? []), ...mine] } : e;
  });
}

/** A label inside a box is a shape of its own: it carries its box's lesson, part and turn to appear. */
function own(made: any[]): any[] {
  const tags = new Map(made.filter((e) => e.customData).map((e) => [e.id, e.customData] as const));
  return made.map((e) => (!e.customData && e.containerId && tags.has(e.containerId) ? { ...e, customData: { ...tags.get(e.containerId), link: undefined } } : e));
}

/** The space some shapes take up (lines and arrows run along their points). */
function boundsOf(els: any[]) {
  let x = Infinity;
  let y = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  for (const e of els) {
    const xs = Array.isArray(e.points) && e.points.length ? e.points.map((p: number[]) => e.x + p[0]) : [e.x, e.x + (e.width ?? 0)];
    const ys = Array.isArray(e.points) && e.points.length ? e.points.map((p: number[]) => e.y + p[1]) : [e.y, e.y + (e.height ?? 0)];
    x = Math.min(x, ...xs);
    y = Math.min(y, ...ys);
    r = Math.max(r, ...xs);
    b = Math.max(b, ...ys);
  }
  return { x, y, width: r - x, height: b - y };
}

export function makePainter(api: any): Painter {
  let measure: Promise<Measure> | null = null;
  // While a lesson plays, the board as it really is. Play only ever shows less of it.
  let held: readonly any[] | null = null;
  const show = (hide: (e: any) => boolean) =>
    api.updateScene({ elements: held!.map((e) => (!e.isDeleted && hide(e) ? { ...e, isDeleted: true } : e)), captureUpdate: CaptureUpdateAction.NEVER });
  return {
    focus(lessonId, part) {
      const now = api.getSceneElements().filter((e: any) => e.customData?.tutor === lessonId && e.customData.part === part);
      if (now.length) void glide(api, boundsOf(now), reducedMotion());
    },
    async replay(lessonId, part, signal) {
      held ??= api.getSceneElementsIncludingDeleted();
      const mine = (e: any) => e.customData?.tutor === lessonId && Number.isInteger(e.customData.part);
      const later = (e: any) => mine(e) && e.customData.part > part;
      const now = held!.filter((e) => !e.isDeleted && mine(e) && e.customData.part === part);
      const calm = reducedMotion();
      // A part with nothing drawn (a spoken answer) leaves the view where it is.
      if (!now.length || calm) {
        show(later);
        if (now.length) await glide(api, boundsOf(now), true);
        return;
      }
      show((e) => later(e) || now.includes(e));
      await glide(api, boundsOf(now), false);
      const batches = [...new Set(now.map((e) => e.customData.batch ?? 0))].sort((a, b) => a - b);
      for (const [i, b] of batches.entries()) {
        if (signal.aborted) return;
        show((e) => later(e) || (now.includes(e) && (e.customData.batch ?? 0) > b));
        if (i < batches.length - 1) await sleep(i === 0 ? 320 : 280);
      }
    },

    endReplay() {
      if (!held) return;
      api.updateScene({ elements: held, captureUpdate: CaptureUpdateAction.NEVER });
      held = null;
    },

    boardText: () => boardText(api.getSceneElements()),
    elements: () => held ?? api.getSceneElementsIncludingDeleted(),
    write(elements, files, show) {
      const have = api.getFiles() ?? {};
      const add = Object.values(files).filter((f: any) => f?.id && !have[f.id]);
      if (add.length) api.addFiles(add);
      // Part-way through playing an answer: the change shows when play ends.
      if (held) return void (held = elements);
      api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      const made = elements.filter((e) => show.includes(e.id) && !e.isDeleted);
      if (!made.length) return;
      // A change in plain sight leaves the view where it is.
      const box = boundsOf(made);
      const { scrollX, scrollY, zoom, width, height } = api.getAppState();
      const [left, top] = [(box.x + scrollX) * zoom.value, (box.y + scrollY) * zoom.value];
      const seen = left >= 0 && top >= 60 && left + box.width * zoom.value <= width && top + box.height * zoom.value <= height - 60;
      if (!seen) void glide(api, box, reducedMotion());
    },

    async paint(section, { lessonId, part, x, signal }) {
      const origin = nextOrigin(api.getSceneElements(), x);
      // On a narrow board a step is laid out narrower too, so it can be read without shrinking it.
      const maxWidth = Math.max(480, (api.getAppState().width - 56) / 0.78);
      const laid = layoutSection(section, origin, { uid, measure: await (measure ??= realMeasure()), tag: { tutor: lessonId, part }, maxWidth });

      const have = api.getFiles() ?? {};
      const files = laid.files.filter((f) => !have[f.id]).map((f) => ({ ...f, created: Date.now() }));
      if (files.length) api.addFiles(files);

      const made = own(tie(convertToExcalidrawElements(laid.elements as any, { regenerateIds: false }) as any[]));
      const batch = (e: any) => e.customData?.batch ?? 0;

      // Bring the place it will be drawn into view first.
      const calm = reducedMotion();
      await glide(api, laid.bounds, calm);

      for (let b = 0; b < laid.batches; b++) {
        const last = b === laid.batches - 1;
        // Stopped part-way (or no motion wanted): put the rest down at once, never half a step.
        const rush = calm || signal.aborted;
        const add = made.filter((e) => (rush ? batch(e) >= b : batch(e) === b));
        if (add.length || last || rush) {
          api.updateScene({
            elements: [...api.getSceneElementsIncludingDeleted(), ...add],
            captureUpdate: last || rush ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.EVENTUALLY,
          });
        }
        if (rush) break;
        if (!last) await sleep(b === 0 ? 320 : 260);
      }
      return { x: origin.x };
    },
  };
}
