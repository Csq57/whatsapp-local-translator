export interface ExtensionSettings {
  onboardingComplete: boolean;
}

const STORAGE_KEY = "whatsappLocalTranslatorSettings";
const DEFAULT_SETTINGS: ExtensionSettings = {
  onboardingComplete: false
};

export async function loadSettings(): Promise<ExtensionSettings> {
  if (!globalThis.chrome?.storage?.local) {
    return { ...DEFAULT_SETTINGS };
  }

  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const value = stored[STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
  return {
    onboardingComplete:
      value?.onboardingComplete ?? DEFAULT_SETTINGS.onboardingComplete
  };
}

export async function saveSettings(
  settings: ExtensionSettings
): Promise<void> {
  if (!globalThis.chrome?.storage?.local) {
    return;
  }
  await chrome.storage.local.set({ [STORAGE_KEY]: settings });
}
