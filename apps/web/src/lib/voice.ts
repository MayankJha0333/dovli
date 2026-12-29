// Reading the whiteboard's answers aloud, with the voices the device already has (the browser's
// speech synthesis: on a Mac these are the system voices, Samantha, Daniel, Rishi and the rest).
// Nothing is sent anywhere and it works offline. Which voice, how fast, and whether it speaks at
// all are settings (Settings → AI → Voice).

import { useSyncExternalStore } from "react";
import { settings } from "./settings";

const RATE = { slow: 0.88, normal: 1, fast: 1.18 } as const;
const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);

let speaking = false;
const listeners = new Set<() => void>();
const setSpeaking = (v: boolean) => {
  if (speaking === v) return;
  speaking = v;
  listeners.forEach((l) => l());
};

/** The voices on this device, the ones that work offline first, then by name. */
export function voices(): SpeechSynthesisVoice[] {
  return [...(synth()?.getVoices() ?? [])].sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name));
}

/** The chosen voice; else one for the text's language (Hindi script gets a Hindi voice); else the device's default. */
export function pickVoice(text: string, name = settings.get().tutorVoiceName, list = voices()): SpeechSynthesisVoice | null {
  const chosen = name ? list.find((v) => v.name === name) : null;
  if (chosen) return chosen;
  const want = /[\u0900-\u097F]/.test(text) ? "hi" : (typeof navigator !== "undefined" ? navigator.language : "en").slice(0, 2).toLowerCase();
  const same = list.filter((v) => v.lang.toLowerCase().startsWith(want));
  const full = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "";
  return same.find((v) => v.default) ?? same.find((v) => v.lang.toLowerCase() === full) ?? same[0] ?? list.find((v) => v.default) ?? list[0] ?? null;
}

/** Words as they should be said: no symbols a voice would spell out. */
export const speakable = (text: string) =>
  text
    .replace(/[→⇒➜]/g, " to ")
    .replace(/[←⇐]/g, " from ")
    .replace(/[*_`#|~<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const voice = {
  /** Whether this device can speak at all. */
  available: () => !!synth(),
  on: () => settings.get().tutorVoice && !!synth(),
  speaking: () => speaking,

  /**
   * Say it. Resolves when it has been said, was stopped, or can't be said (no voices, as on some
   * Linux setups): the lesson never waits on a voice that isn't there.
   */
  speak(text: string, opts: { signal?: AbortSignal; force?: boolean } = {}): Promise<void> {
    const s = synth();
    const words = speakable(text);
    if (!s || !words || (!opts.force && !settings.get().tutorVoice) || opts.signal?.aborted) return Promise.resolve();
    return new Promise<void>((resolve) => {
      s.cancel();
      const u = new SpeechSynthesisUtterance(words);
      const v = pickVoice(words);
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      }
      u.rate = RATE[settings.get().tutorVoiceRate];
      let done = false;
      let started = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(guard);
        window.clearTimeout(limit);
        opts.signal?.removeEventListener("abort", stop);
        if (current === u) {
          current = null;
          setSpeaking(false);
        }
        resolve();
      };
      const stop = () => {
        if (current === u) s.cancel();
        finish();
      };
      // No voice starts within a moment: there's nothing to wait for.
      const guard = window.setTimeout(() => !started && stop(), 2500);
      // And never longer than the words could take, in case "end" is never sent.
      const limit = window.setTimeout(stop, 4000 + words.length * 110);
      u.onstart = () => {
        started = true;
        setSpeaking(true);
      };
      u.onend = finish;
      u.onerror = finish;
      opts.signal?.addEventListener("abort", stop);
      current = u;
      s.speak(u);
    });
  },

  stop() {
    current = null;
    synth()?.cancel();
    setSpeaking(false);
  },

  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

// Kept so the utterance isn't thrown away mid-sentence (a long-standing browser quirk).
let current: SpeechSynthesisUtterance | null = null;

export function useSpeaking(): boolean {
  return useSyncExternalStore(voice.subscribe, voice.speaking, () => false);
}

/** The device's voices, once they have loaded (they arrive a moment after the page does). */
export function useVoices(): SpeechSynthesisVoice[] {
  return useSyncExternalStore(
    (l) => {
      const s = synth();
      s?.addEventListener?.("voiceschanged", l);
      return () => s?.removeEventListener?.("voiceschanged", l);
    },
    voiceSnapshot,
    () => EMPTY,
  );
}
const EMPTY: SpeechSynthesisVoice[] = [];
let cache: SpeechSynthesisVoice[] = EMPTY;
function voiceSnapshot() {
  const now = voices();
  if (now.length !== cache.length || now.some((v, i) => v !== cache[i])) cache = now;
  return cache;
}
