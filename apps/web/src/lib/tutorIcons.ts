// The little pictures inside a tutor diagram's boxes: one simple line drawing for each name in
// ICONS (tutorCore.ts), each in a colour family of its own. They go on the board as tiny SVG
// pictures (about 500 characters each, kept once per board however many boxes use them), so a
// lesson adds almost nothing to the page's size and every box and label stays editable.

import type { IconName } from "./tutorCore";

export type Tone = "blue" | "violet" | "green" | "orange" | "pink" | "teal" | "yellow" | "gray";

/** line: the drawing itself (a mid tone that reads on light and dark boards). tint/edge: its box. */
export const TONES: Record<Tone, { line: string; tint: string; edge: string }> = {
  blue: { line: "#339af0", tint: "#e7f5ff", edge: "#a5d8ff" },
  violet: { line: "#845ef7", tint: "#f3f0ff", edge: "#d0bfff" },
  green: { line: "#37b24d", tint: "#ebfbee", edge: "#b2f2bb" },
  orange: { line: "#fd7e14", tint: "#fff4e6", edge: "#ffd8a8" },
  pink: { line: "#f06595", tint: "#fff0f6", edge: "#fcc2d7" },
  teal: { line: "#15aabf", tint: "#e3fafc", edge: "#99e9f2" },
  yellow: { line: "#f59f00", tint: "#fff9db", edge: "#ffec99" },
  gray: { line: "#868e96", tint: "#f1f3f5", edge: "#dee2e6" },
};

// Each drawing sits in a 24 × 24 box, drawn with a 1.8 round stroke and no fill.
const ART: Record<IconName, [Tone, string]> = {
  user: ["blue", '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>'],
  users: ["blue", '<circle cx="9" cy="8.5" r="3"/><path d="M3 19.5c0-3 2.7-5 6-5s6 2 6 5"/><path d="M15.5 5.8a3 3 0 0 1 0 5.4M17.5 14.8c2.1.6 3.5 2.3 3.5 4.7"/>'],
  browser: ["blue", '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 9h18M6.2 6.8h.01M8.8 6.8h.01"/>'],
  phone: ["blue", '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.2h2"/>'],
  server: ["violet", '<rect x="3.5" y="4" width="17" height="6.5" rx="2"/><rect x="3.5" y="13.5" width="17" height="6.5" rx="2"/><path d="M7 7.25h.01M7 16.75h.01M11 7.25h6M11 16.75h6"/>'],
  database: ["green", '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>'],
  cache: ["orange", '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>'],
  cloud: ["teal", '<path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.9a4.8 4.8 0 0 1-.8 9.6z"/>'],
  globe: ["teal", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.6 2.5 3.9 5.5 3.9 9s-1.3 6.5-3.9 9c-2.6-2.5-3.9-5.5-3.9-9S9.4 5.5 12 3z"/>'],
  balancer: ["violet", '<circle cx="5" cy="12" r="2.2"/><circle cx="19" cy="5" r="2.2"/><circle cx="19" cy="12" r="2.2"/><circle cx="19" cy="19" r="2.2"/><path d="M7.2 12h9.6M7 11l9.9-5M7 13l9.9 5"/>'],
  queue: ["pink", '<rect x="3" y="7" width="4.5" height="10" rx="1.2"/><rect x="9.75" y="7" width="4.5" height="10" rx="1.2"/><rect x="16.5" y="7" width="4.5" height="10" rx="1.2"/>'],
  api: ["violet", '<path d="M9 2.5v5M15 2.5v5"/><path d="M6.5 7.5h11v4a5.5 5.5 0 0 1-11 0z"/><path d="M12 17v4.5"/>'],
  code: ["violet", '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15"/>'],
  gear: ["gray", '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.6"/><path d="M12 2.6v2.8M12 18.6v2.8M2.6 12h2.8M18.6 12h2.8M5.4 5.4l1.9 1.9M16.7 16.7l1.9 1.9M18.6 5.4l-1.9 1.9M7.3 16.7l-1.9 1.9"/>'],
  file: ["gray", '<path d="M7 3h7l4 4v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M14 3v4h4M9 12.5h6M9 16.5h4"/>'],
  folder: ["yellow", '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>'],
  mail: ["pink", '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7.5 8 5.5 8-5.5"/>'],
  search: ["teal", '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'],
  chart: ["green", '<path d="M4 4v16h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>'],
  clock: ["orange", '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'],
  lock: ["yellow", '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'],
  key: ["yellow", '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M16 7l3 3M13.5 9.5l2 2"/>'],
  shield: ["green", '<path d="M12 2.8 4.5 5.8v5.7c0 4.6 3 8.3 7.5 9.7 4.5-1.4 7.5-5.1 7.5-9.7V5.8z"/><path d="m9 12 2.2 2.2L15.2 10"/>'],
  link: ["teal", '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>'],
  image: ["pink", '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m4 17 5-5 4 4 3-3 4.5 4.5"/>'],
  bell: ["orange", '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/>'],
  cart: ["orange", '<path d="M3 4h2.5l2.2 10.5h10.3l2-7.5H6.6"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>'],
  money: ["green", '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2c-.5-.9-1.5-1.4-2.8-1.4-1.7 0-2.9.8-2.9 2.1 0 3 5.9 1.3 5.9 4.3 0 1.3-1.3 2.1-3 2.1-1.4 0-2.5-.6-3-1.5M12 6v1.8M12 16.3V18"/>'],
  cpu: ["violet", '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>'],
  box: ["gray", '<path d="M12 2.8 20 7v10l-8 4.2L4 17V7z"/><path d="M4 7l8 4.2L20 7M12 11.2v10"/>'],
  idea: ["yellow", '<path d="M9 17.5h6M10 20.5h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2h5c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3z"/>'],
  book: ["blue", '<path d="M12 6.5C10.5 5 8 4.5 4 4.5v13c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-13c-4 0-6.5.5-8 2zM12 6.5v13"/>'],
  star: ["yellow", '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/>'],
  check: ["green", '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.8L16.2 9.5"/>'],
  warning: ["orange", '<path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2h.01"/>'],
  leaf: ["green", '<path d="M5 19c0-8 5-13.5 14.5-14.5C19 14 14 19.5 5 19z"/><path d="M5 19 13 11"/>'],
  heart: ["pink", '<path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 7.5 2.5c0 5.4-7.5 10-7.5 10z"/>'],
  sun: ["yellow", '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.3M12 19.2v2.3M2.5 12h2.3M19.2 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>'],
  drop: ["teal", '<path d="M12 3s-6.5 7-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 10 12 3 12 3z"/>'],
  atom: ["violet", '<circle cx="12" cy="12" r="1.5"/><ellipse cx="12" cy="12" rx="9.5" ry="4"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(120 12 12)"/>'],
  flask: ["teal", '<path d="M9.5 3h5M10 3v6.5L4.8 18a2 2 0 0 0 1.7 3h11a2 2 0 0 0 1.7-3L14 9.5V3"/><path d="M7.5 15h9"/>'],
};

export const iconTone = (name: IconName): Tone => ART[name][0];

/** The drawing as a complete SVG file. */
export function iconSvg(name: IconName): string {
  const [tone, art] = ART[name];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="${TONES[tone].line}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${art}</svg>`;
}

/** The id the picture is kept under on a board: the same icon is stored once. */
export const iconFileId = (name: IconName) => `dovli-tutor-icon-${name}`;

/** The drawing as a data: address, ready to be a picture on the board. */
export const iconDataUrl = (name: IconName) => `data:image/svg+xml;base64,${btoa(iconSvg(name))}`;
