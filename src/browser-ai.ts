export type ModelAvailability =
  | "unavailable"
  | "downloadable"
  | "downloading"
  | "available";

export interface ModelDownloadProgressEvent extends Event {
  loaded: number;
}

export interface ModelDownloadMonitor {
  addEventListener(
    type: "downloadprogress",
    listener: (event: ModelDownloadProgressEvent) => void
  ): void;
}

export interface LanguageDetectionResult {
  detectedLanguage: string;
  confidence: number;
}

export interface LanguageDetectorSession {
  detect(text: string): Promise<LanguageDetectionResult[]>;
  destroy?(): void;
}

export interface LanguageDetectorFactory {
  availability(): Promise<ModelAvailability>;
  create(options?: {
    monitor?: (monitor: ModelDownloadMonitor) => void;
  }): Promise<LanguageDetectorSession>;
}

export interface TranslatorSession {
  translate(text: string): Promise<string>;
  destroy?(): void;
}

export interface TranslatorFactory {
  availability(options: {
    sourceLanguage: string;
    targetLanguage: string;
  }): Promise<ModelAvailability>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: ModelDownloadMonitor) => void;
  }): Promise<TranslatorSession>;
}

export interface BrowserAIGlobals {
  LanguageDetector?: LanguageDetectorFactory;
  Translator?: TranslatorFactory;
}

export function getBrowserAI(): BrowserAIGlobals {
  return globalThis as typeof globalThis & BrowserAIGlobals;
}
