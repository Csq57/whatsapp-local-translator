import { isLanguage, type Language } from "./languages";
export interface ExtensionSettings {
  onboardingComplete: boolean;
  requested: boolean;
  incoming: Language;
  outgoing: Language;
}

const STORAGE_KEY = "whatsappLocalTranslatorSettings";
const DEFAULT_SETTINGS: ExtensionSettings = {
  onboardingComplete: false, requested: false, incoming: "zh", outgoing: "en"
};

export async function loadSettings(): Promise<ExtensionSettings> {
  if (!globalThis.chrome?.storage?.local) {
    return { ...DEFAULT_SETTINGS };
  }

  const stored = await chrome.storage.local.get([STORAGE_KEY, "incoming", "outgoing"]);
  const value = stored[STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
  return {
    onboardingComplete:
      value?.onboardingComplete === true,
    requested: value?.requested === true,
    incoming: isLanguage(stored.incoming) ? stored.incoming : "zh",
    outgoing: isLanguage(stored.outgoing) ? stored.outgoing : "en"
  };
}

export async function saveSettings(
  settings: ExtensionSettings
): Promise<void> {
  if (!globalThis.chrome?.storage?.local) {
    return;
  }
  const { requested, onboardingComplete } = settings;
  await chrome.storage.local.set({ [STORAGE_KEY]: { requested, onboardingComplete } });
}

export async function saveLanguage(direction: "incoming" | "outgoing", value: Language) {
  await globalThis.chrome?.storage?.local?.set({ [direction]: value });
}
