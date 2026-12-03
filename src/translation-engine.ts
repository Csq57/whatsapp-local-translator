import { proseWithoutLinks, translateKeepingLinks } from "./links";
import { openModel } from "./model-session";
import {
  getBrowserAI,
  type LanguageDetectionResult,
  type LanguageDetectorSession,
  type ModelAvailability,
  type ModelDownloadMonitor,
  type TranslatorSession
} from "./browser-ai";

export interface Detection {
  language: string;
  confidence: number;
}

export interface TranslationProgress {
  kind: "detector" | "language-pair";
  loaded: number;
  ready?: boolean;
  sourceLanguage?: string;
  targetLanguage?: string;
}

export type ProgressCallback = (progress: TranslationProgress) => void;

export interface TranslationEngine {
  isSupported(): boolean;
  coreAvailability(): Promise<ModelAvailability>;
  prepareCore(onProgress?: ProgressCallback): Promise<void>;
  initializeAvailableCore(): Promise<void>;
  detect(text: string): Promise<Detection | null>;
  pairAvailability(
    sourceLanguage: string,
    targetLanguage: string
  ): Promise<ModelAvailability>;
  preparePair(
    sourceLanguage: string,
    targetLanguage: string,
    onProgress?: ProgressCallback
  ): Promise<void>;
  translate(
    text: string,
    sourceLanguage: string,
    targetLanguage: string
  ): Promise<string>;
}

export class UnsupportedBrowserError extends Error {
  constructor() {
    super("当前浏览器不支持本地语言检测或翻译 API。");
    this.name = "UnsupportedBrowserError";
  }
}

export class TranslationCoreNotReadyError extends Error {
  constructor() {
    super("本地语言检测模型尚未准备好。");
    this.name = "TranslationCoreNotReadyError";
  }
}

export class LanguagePackRequiredError extends Error {
  constructor(
    readonly sourceLanguage: string,
    readonly targetLanguage: string
  ) {
    super(`需要下载 ${sourceLanguage} → ${targetLanguage} 本地语言包。`);
    this.name = "LanguagePackRequiredError";
  }
}

export class UnsupportedLanguagePairError extends Error {
  constructor(
    readonly sourceLanguage: string,
    readonly targetLanguage: string
  ) {
    super(`不支持 ${sourceLanguage} → ${targetLanguage} 翻译。`);
    this.name = "UnsupportedLanguagePairError";
  }
}

export class BrowserTranslationEngine implements TranslationEngine {
  private detector?: LanguageDetectorSession;
  private readonly translators = new Map<string, TranslatorSession>();
  private readonly translatorPromises = new Map<
    string,
    Promise<TranslatorSession>
  >();
  private readonly translationCache = new Map<string, string>();
  private readonly queues = new Map<string, Promise<void>>();

  isSupported(): boolean {
    const ai = getBrowserAI();
    return Boolean(ai.LanguageDetector && ai.Translator);
  }

  async coreAvailability(): Promise<ModelAvailability> {
    const ai = this.requireAI();
    return ai.LanguageDetector.availability();
  }

  async prepareCore(onProgress?: ProgressCallback): Promise<void> {
    const ai = this.requireAI();

    const detector = openModel(
      () => ai.LanguageDetector.create({
        monitor: this.progressMonitor(onProgress, { kind: "detector" })
      }),
      () => ai.LanguageDetector.availability()
    ).then(session => {
      this.detector = session;
      onProgress?.({ kind: "detector", loaded: 1, ready: true });
    });

    // Both directions use the same Chrome pack. Start its download in the
    // click handler and open the reverse session once the pack is installed.
    const pair = async (sourceLanguage: string, targetLanguage: string) => {
      await this.createTranslator(sourceLanguage, targetLanguage, onProgress);
      onProgress?.({ kind: "language-pair", sourceLanguage, targetLanguage, loaded: 1, ready: true });
    };
    await Promise.all([
      detector,
      pair("en", "zh").then(() => pair("zh", "en"))
    ]);
  }

  async initializeAvailableCore(): Promise<void> {
    const ai = this.requireAI();
    if ((await ai.LanguageDetector.availability()) !== "available") {
      throw new TranslationCoreNotReadyError();
    }
    this.detector = await ai.LanguageDetector.create();
  }

  async detect(text: string): Promise<Detection | null> {
    const normalizedText = proseWithoutLinks(text);
    if (!normalizedText) {
      return null;
    }

    const detector = this.detector;
    if (!detector) {
      throw new TranslationCoreNotReadyError();
    }

    const results = await detector.detect(normalizedText);
    const best = results
      .filter(this.isValidDetection)
      .sort((left, right) => right.confidence - left.confidence)[0];

    if (!best) {
      return null;
    }

    return {
      language: normalizeLanguageCode(best.detectedLanguage),
      confidence: best.confidence
    };
  }

  async pairAvailability(
    sourceLanguage: string,
    targetLanguage: string
  ): Promise<ModelAvailability> {
    const ai = this.requireAI();
    return ai.Translator.availability({
      sourceLanguage: normalizeLanguageCode(sourceLanguage),
      targetLanguage: normalizeLanguageCode(targetLanguage)
    });
  }

  async preparePair(
    sourceLanguage: string,
    targetLanguage: string,
    onProgress?: ProgressCallback
  ): Promise<void> {
    await this.createTranslator(
      normalizeLanguageCode(sourceLanguage),
      normalizeLanguageCode(targetLanguage),
      onProgress
    );
  }

  async translate(
    text: string,
    sourceLanguage: string,
    targetLanguage: string
  ): Promise<string> {
    const source = normalizeLanguageCode(sourceLanguage);
    const target = normalizeLanguageCode(targetLanguage);
    const normalizedText = text.trim();

    if (!normalizedText || source === target) {
      return text;
    }

    const cacheKey = `${source}\u0000${target}\u0000${normalizedText}`;
    const cached = this.translationCache.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    return this.enqueue(this.pairKey(source, target), async () => {
      const queuedCache = this.translationCache.get(cacheKey);
      if (queuedCache !== undefined) {
        return queuedCache;
      }

      const translator = await this.getAvailableTranslator(source, target);
      const translated = await translateKeepingLinks(normalizedText, part => translator.translate(part));
      this.translationCache.set(cacheKey, translated);
      return translated;
    });
  }

  private requireAI() {
    const ai = getBrowserAI();
    if (!ai.LanguageDetector || !ai.Translator) {
      throw new UnsupportedBrowserError();
    }
    return {
      LanguageDetector: ai.LanguageDetector,
      Translator: ai.Translator
    };
  }

  private async getAvailableTranslator(
    sourceLanguage: string,
    targetLanguage: string
  ): Promise<TranslatorSession> {
    const key = this.pairKey(sourceLanguage, targetLanguage);
    const existing = this.translators.get(key);
    if (existing) {
      return existing;
    }

    const availability = await this.pairAvailability(
      sourceLanguage,
      targetLanguage
    );
    if (availability === "unavailable") {
      throw new UnsupportedLanguagePairError(
        sourceLanguage,
        targetLanguage
      );
    }
    if (availability !== "available") {
      throw new LanguagePackRequiredError(sourceLanguage, targetLanguage);
    }

    return this.createTranslator(sourceLanguage, targetLanguage);
  }

  private createTranslator(
    sourceLanguage: string,
    targetLanguage: string,
    onProgress?: ProgressCallback
  ): Promise<TranslatorSession> {
    const source = normalizeLanguageCode(sourceLanguage);
    const target = normalizeLanguageCode(targetLanguage);
    const key = this.pairKey(source, target);
    const existing = this.translators.get(key);
    if (existing) {
      return Promise.resolve(existing);
    }

    const inFlight = this.translatorPromises.get(key);
    if (inFlight) {
      return inFlight;
    }

    const ai = this.requireAI();
    const promise = openModel(() => ai.Translator.create({
      sourceLanguage: source,
      targetLanguage: target,
      monitor: this.progressMonitor(onProgress, {
        kind: "language-pair",
        sourceLanguage: source,
        targetLanguage: target
      })
    }), () => ai.Translator.availability({ sourceLanguage: source, targetLanguage: target }))
      .then((translator) => {
        this.translators.set(key, translator);
        this.translatorPromises.delete(key);
        return translator;
      })
      .catch((error: unknown) => {
        this.translatorPromises.delete(key);
        throw error;
      });

    this.translatorPromises.set(key, promise);
    return promise;
  }

  private progressMonitor(
    onProgress: ProgressCallback | undefined,
    context: Omit<TranslationProgress, "loaded" | "ready">
  ): ((monitor: ModelDownloadMonitor) => void) | undefined {
    if (!onProgress) {
      return undefined;
    }

    return (monitor) => {
      monitor.addEventListener("downloadprogress", (event) => {
        onProgress({
          ...context,
          loaded: Math.max(0, Math.min(1, event.loaded))
        });
      });
    };
  }

  private isValidDetection(
    result: LanguageDetectionResult
  ): result is LanguageDetectionResult {
    return (
      typeof result.detectedLanguage === "string" &&
      result.detectedLanguage.length > 0 &&
      Number.isFinite(result.confidence)
    );
  }

  private pairKey(sourceLanguage: string, targetLanguage: string): string {
    return `${sourceLanguage}->${targetLanguage}`;
  }

  private enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(task);
    this.queues.set(
      key,
      current.then(
        () => undefined,
        () => undefined
      )
    );
    return current;
  }
}

export function normalizeLanguageCode(language: string): string {
  const normalized = language.trim().replace("_", "-").toLowerCase();
  if (normalized === "zh-hant" || normalized.startsWith("zh-hant-")) {
    return "zh-Hant";
  }
  if (normalized.startsWith("zh")) {
    return "zh";
  }
  return normalized.split("-")[0] ?? normalized;
}
