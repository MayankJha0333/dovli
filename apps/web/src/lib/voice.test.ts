import { describe, expect, it } from "vitest";
import { pickVoice, speakable } from "./voice";

const v = (name: string, lang: string, isDefault = false) => ({ name, lang, default: isDefault, localService: true, voiceURI: name }) as SpeechSynthesisVoice;
const list = [v("Daniel", "en-GB"), v("Samantha", "en-US", true), v("Lekha", "hi-IN"), v("Thomas", "fr-FR")];

describe("choosing a voice", () => {
  it("uses the voice chosen in settings", () => {
    expect(pickVoice("hello", "Daniel", list)?.name).toBe("Daniel");
  });
  it("falls back to the device's voice for the language when the chosen one is gone", () => {
    expect(pickVoice("hello", "Removed Voice", list)?.name).toBe("Samantha");
  });
  it("reads Hindi script with a Hindi voice", () => {
    expect(pickVoice("नमस्ते, यह कैसे काम करता है", "", list)?.name).toBe("Lekha");
  });
  it("has nothing to pick on a device without voices", () => {
    expect(pickVoice("hello", "", [])).toBeNull();
  });
});

describe("words as they're said", () => {
  it("says arrows as words and drops marks a voice would spell out", () => {
    expect(speakable("Browser → server, then **back** ← `cache`")).toBe("Browser to server, then back from cache");
  });
});
