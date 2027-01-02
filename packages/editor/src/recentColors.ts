import { toHex } from "@dovli/core";

// The colours someone picked lately, kept on this device for the Format panel.

const KEY = "dovli.recentColors.v1";
const MAX = 6;

export function recentColors(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.map(toHex).filter((c): c is string => !!c).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function rememberColor(hex: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([hex, ...recentColors().filter((c) => c !== hex)].slice(0, MAX)));
  } catch {
    /* storage is full or off: the colour still applies */
  }
}
