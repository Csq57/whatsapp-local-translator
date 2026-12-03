import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSettings, saveLanguage, saveSettings } from "../src/settings";

afterEach(() => vi.unstubAllGlobals());

describe("settings", () => {
  it("migrates a previous installation and stores each language independently", async () => {
    const store: Record<string, unknown> = { whatsappLocalTranslatorSettings: { onboardingComplete: true } };
    vi.stubGlobal("chrome", { storage: { local: {
      get: async () => store,
      set: async (patch: Record<string, unknown>) => Object.assign(store, patch)
    } } });
    const old = await loadSettings();
    expect(old).toMatchObject({ onboardingComplete: true, incoming: "zh", outgoing: "en" });
    await Promise.all([saveLanguage("incoming", "ja"), saveLanguage("outgoing", "fr")]);
    await saveSettings(old);
    expect(await loadSettings()).toMatchObject({ incoming: "ja", outgoing: "fr" });
  });
});
