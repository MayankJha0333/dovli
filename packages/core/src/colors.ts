// A colour someone picked themselves is stored as "#rrggbb" wherever a named colour ("red") could be.

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const fromChannels = (c: number[]) => `#${c.map(hex2).join("")}`;

/** "#rrggbb" for a picked colour, however it was written (#abc, rgb()); null for a colour name. */
export function toHex(value: unknown): string | null {
  const v = String(value ?? "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(v);
  return rgb ? fromChannels([+rgb[1], +rgb[2], +rgb[3]]) : null;
}

/** The colour mixed into white: `amount` 0 is white, 1 the colour itself. */
export const tintOnWhite = (hex: string, amount: number) => fromChannels(channels(hex).map((c) => 255 - (255 - c) * amount));

function contrastOnWhite(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => (c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** The colour, darkened as far as it needs to be read as text on white paper. */
export function readableOnWhite(hex: string): string {
  let c = hex;
  while (contrastOnWhite(c) < 4.5) c = fromChannels(channels(c).map((x) => x * 0.9));
  return c;
}
