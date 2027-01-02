// Built-in page covers: gradients, soft meshes and quiet patterns drawn in CSS, so they cost nothing to load.
// A page stores "g:<id>" for one of these, "file:<id>" for an uploaded image, or a web address.

export interface CoverPreset {
  id: string;
  name: string;
  css: string;
}

export const COVER_PRESETS: CoverPreset[] = [
  { id: "dawn", name: "Dawn", css: "linear-gradient(120deg, #fbc2eb 0%, #a6c1ee 100%)" },
  { id: "citrus", name: "Citrus", css: "linear-gradient(120deg, #f6d365 0%, #fda085 100%)" },
  { id: "meadow", name: "Meadow", css: "linear-gradient(120deg, #d4fc79 0%, #96e6a1 100%)" },
  { id: "lagoon", name: "Lagoon", css: "linear-gradient(120deg, #84fab0 0%, #8fd3f4 100%)" },
  { id: "dusk", name: "Dusk", css: "linear-gradient(135deg, #2a3a8f 0%, #8e5fbf 60%, #f6b19c 100%)" },
  { id: "ink", name: "Ink", css: "linear-gradient(135deg, #1b1d24 0%, #3b3f4d 100%)" },
  { id: "paper", name: "Paper", css: "linear-gradient(180deg, #efece6 0%, #ddd8cd 100%)" },
  { id: "aurora", name: "Aurora", css: "radial-gradient(ellipse at 20% 20%, #40d2aa 0%, transparent 50%), radial-gradient(ellipse at 80% 40%, #8c5ae6 0%, transparent 55%), #0b0d14" },
  // Richer blends.
  { id: "sunset", name: "Sunset", css: "linear-gradient(160deg, #2b1c49 0%, #8a3b6e 34%, #e4685c 66%, #f9b56b 100%)" },
  { id: "ocean", name: "Ocean", css: "linear-gradient(175deg, #a8e0dd 0%, #2f9fb0 45%, #14587a 75%, #0b2a4a 100%)" },
  { id: "forest", name: "Forest", css: "linear-gradient(150deg, #b7d3a8 0%, #4e8061 45%, #1d4332 100%)" },
  { id: "rose", name: "Rose", css: "linear-gradient(115deg, #f9e0d9 0%, #e9a6a6 50%, #b9647f 100%)" },
  // Soft meshes.
  { id: "nectar", name: "Nectar", css: "radial-gradient(at 12% 20%, #ffd3a5 0, transparent 55%), radial-gradient(at 78% 12%, #fd6585 0, transparent 50%), radial-gradient(at 65% 95%, #ffe29f 0, transparent 55%), radial-gradient(at 20% 100%, #ff9a9e 0, transparent 50%), #ffc3a0" },
  { id: "opal", name: "Opal", css: "radial-gradient(at 15% 30%, #c2f0e4 0, transparent 50%), radial-gradient(at 55% 0%, #d9d2ff 0, transparent 55%), radial-gradient(at 88% 45%, #ffd6ec 0, transparent 50%), radial-gradient(at 45% 100%, #cfe6ff 0, transparent 55%), #f4f1fb" },
  { id: "nebula", name: "Nebula", css: "radial-gradient(at 22% 75%, #7b2ff7 0, transparent 50%), radial-gradient(at 70% 20%, #f107a3 0, transparent 45%), radial-gradient(at 92% 90%, #2753d6 0, transparent 55%), #140b2e" },
  { id: "moss", name: "Moss", css: "radial-gradient(at 20% 0%, #d8e4bc 0, transparent 55%), radial-gradient(at 80% 30%, #7d9d6a 0, transparent 55%), radial-gradient(at 30% 100%, #3f5f45 0, transparent 60%), #a9bd8f" },
  { id: "peach", name: "Peach", css: "radial-gradient(at 80% 80%, #ffb7a1 0, transparent 55%), radial-gradient(at 10% 70%, #ffe1c4 0, transparent 55%), #fbd3c1" },
  // Quiet patterns.
  { id: "dots", name: "Dots", css: "radial-gradient(#8d877c 1.2px, transparent 1.6px) 0 0 / 14px 14px, #ece8df" },
  { id: "grid", name: "Grid", css: "linear-gradient(rgba(58,84,140,.18) 1px, transparent 1px) 0 0 / 22px 22px, linear-gradient(90deg, rgba(58,84,140,.18) 1px, transparent 1px) 0 0 / 22px 22px, #eef1f8" },
  { id: "stripes", name: "Stripes", css: "repeating-linear-gradient(135deg, #e7ddcb 0 14px, #ddd0b8 14px 28px)" },
  { id: "rings", name: "Rings", css: "repeating-radial-gradient(circle at 82% 120%, #2d4a53 0 18px, #3a5a63 18px 19px, #2d4a53 19px 36px)" },
  { id: "waves", name: "Waves", css: "radial-gradient(circle at 50% 100%, transparent 18px, rgba(255,255,255,.5) 19px 20px, transparent 21px 27px, rgba(255,255,255,.5) 28px 29px, transparent 30px) 0 0 / 56px 30px, #7fa8c9" },
  { id: "weave", name: "Weave", css: "repeating-linear-gradient(0deg, rgba(255,255,255,.07) 0 2px, transparent 2px 6px), repeating-linear-gradient(90deg, rgba(255,255,255,.07) 0 2px, transparent 2px 6px), #6f4e5c" },
  { id: "starfield", name: "Starfield", css: "radial-gradient(#fff 1px, transparent 1.4px) 0 0 / 47px 53px, radial-gradient(rgba(255,255,255,.6) .8px, transparent 1.2px) 19px 23px / 31px 37px, linear-gradient(170deg, #0d1330, #232c63)" },
];

export function coverPreset(value: string | null | undefined): CoverPreset | null {
  if (!value?.startsWith("g:")) return null;
  return COVER_PRESETS.find((c) => c.id === value.slice(2)) ?? null;
}
