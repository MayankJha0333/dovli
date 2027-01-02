import { createContext, useContext, useEffect, useState } from "react";
import { fileUrl, type Page, type SubpageFill } from "@dovli/core";
import { coverPreset } from "@dovli/theme";
import { useBridge } from "../bridge";

// What a sub-page card can be filled with. A new fill is added to CARD_FILLS and to SUBPAGE_FILLS.

/**
 * `tone` says how text sits on the fill (editor.css): a tint follows the page's own ink, a light
 * gradient takes dark ink, and a dark one (or a picture) white ink over a scrim.
 */
export interface CardFillLook {
  label: string;
  tone?: "tint" | "light" | "dark" | "cover";
  background?: string;
}

const tint = (label: string, hue: string): CardFillLook => ({ label, tone: "tint", background: `color-mix(in oklab, ${hue} 15%, var(--d-panel))` });
const gradient = (id: string, tone: "light" | "dark"): CardFillLook => ({ label: coverPreset(`g:${id}`)!.name, tone, background: coverPreset(`g:${id}`)!.css });

export const CARD_FILLS: Record<SubpageFill, CardFillLook> = {
  default: { label: "No fill" },
  accent: tint("Accent", "var(--d-accent)"),
  sky: tint("Sky", "#3b82d6"),
  sage: tint("Sage", "#4f9a68"),
  sand: tint("Sand", "#c08a34"),
  rose: tint("Rose", "#d15a78"),
  cover: { label: "Page cover", tone: "cover" },
  "g:dawn": gradient("dawn", "light"),
  "g:peach": gradient("peach", "light"),
  "g:lagoon": gradient("lagoon", "light"),
  "g:opal": gradient("opal", "light"),
  "g:ocean": gradient("ocean", "dark"),
  "g:dusk": gradient("dusk", "dark"),
  "g:forest": gradient("forest", "dark"),
  "g:ink": gradient("ink", "dark"),
};

/** The page's cover as CSS (a built-in gradient) or as a picture's address. */
export function useCover(cover: string | null | undefined) {
  const bridge = useBridge();
  const preset = coverPreset(cover);
  const url = !cover || preset || cover.startsWith("g:") ? "" : cover.startsWith("file:") ? fileUrl(cover.slice(5)) : cover;
  const [src, setSrc] = useState("");
  useEffect(() => {
    let on = true;
    setSrc("");
    if (url) void (bridge.resolveFileUrl ? bridge.resolveFileUrl(url) : Promise.resolve(url)).then((u) => on && setSrc(u)).catch(() => {});
    return () => {
      on = false;
    };
  }, [url, bridge]);
  return { css: preset?.css, src };
}

/** The fill a card can actually show: a page with no cover has no cover to fill with. */
export const shownFill = (fill: SubpageFill, page: Page): SubpageFill => (fill === "cover" && !page.cover ? "default" : fill);

export const CardFillContext = createContext<{ fill: SubpageFill; page: Page } | null>(null);

/** The fill itself, painted behind a card's words. */
export function CardBackdrop() {
  const card = useContext(CardFillContext);
  if (!card || card.fill === "default") return null;
  return <Backdrop fill={card.fill} page={card.page} />;
}

export function Backdrop({ fill, page }: { fill: SubpageFill; page: Page | undefined }) {
  const cover = useCover(fill === "cover" ? page?.cover : null);
  return (
    <span aria-hidden="true" className="dovli-card-backdrop" style={{ background: fill === "cover" ? cover.css : CARD_FILLS[fill].background }}>
      {cover.src && <img src={cover.src} alt="" className="size-full object-cover" />}
    </span>
  );
}
