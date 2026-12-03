import { describe, expect, it, vi } from "vitest";
import type {
  LanguageDetectorFactory,
  ModelAvailability,
  ModelDownloadMonitor,
  TranslatorFactory,
  TranslatorSession
} from "../src/browser-ai";
import {
  BrowserTranslationEngine,
  LanguagePackRequiredError
} from "../src/translation-engine";

describe("BrowserTranslationEngine", () => {
  it("reports unsupported when the built-in APIs are absent", () => {
    vi.stubGlobal("LanguageDetector", undefined);
    vi.stubGlobal("Translator", undefined);
    expect(new BrowserTranslationEngine().isSupported()).toBe(false);
  });

  it("prepares the detector and both Chinese/English directions", async () => {
    const detect = vi.fn().mockResolvedValue([
      { detectedLanguage: "en-US", confidence: 0.82 },
      { detectedLanguage: "fr", confidence: 0.18 }
    ]);
    const detectorCreate = vi.fn(async (options?: MonitorOptions) => {
      emitProgress(options?.monitor, 0.5);
      return { detect };
    });
    const translatorCreate = vi.fn(async (options: TranslatorCreateOptions) => {
      emitProgress(options.monitor, 1);
      return { translate: vi.fn(async (text: string) => text) };
    });
    installAI(detectorCreate, translatorCreate);

    const progress = vi.fn();
    const engine = new BrowserTranslationEngine();
    await engine.prepareCore(progress);

    expect(detectorCreate).toHaveBeenCalledTimes(1);
    expect(translatorCreate).toHaveBeenCalledTimes(2);
    expect(translatorCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceLanguage: "en",
        targetLanguage: "zh"
      })
    );
    expect(translatorCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceLanguage: "zh",
        targetLanguage: "en"
      })
    );
    await expect(engine.detect("Hello")).resolves.toEqual({
      language: "en",
      confidence: 0.82
    });
    expect(progress).toHaveBeenCalled();
  });

  it("caches translations within the tab session", async () => {
    const translate = vi.fn(async () => "你好");
    installAI(
      vi.fn(async () => ({
        detect: vi
          .fn()
          .mockResolvedValue([{ detectedLanguage: "en", confidence: 1 }])
      })),
      vi.fn(async () => ({ translate }))
    );

    const engine = new BrowserTranslationEngine();
    await engine.prepareCore();
    await expect(engine.translate("Hello", "en", "zh")).resolves.toBe("你好");
    await expect(engine.translate("Hello", "en", "zh")).resolves.toBe("你好");
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it("serializes work for the same language pair", async () => {
    const first = deferred<string>();
    const translate = vi
      .fn<TranslatorSession["translate"]>()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce("第二条");
    installAI(
      vi.fn(async () => ({
        detect: vi
          .fn()
          .mockResolvedValue([{ detectedLanguage: "es", confidence: 1 }])
      })),
      vi.fn(async () => ({ translate })),
      "available"
    );

    const engine = new BrowserTranslationEngine();
    await engine.prepareCore();
    const firstTranslation = engine.translate("uno", "es", "zh");
    const secondTranslation = engine.translate("dos", "es", "zh");
    await vi.waitFor(() => {
      expect(translate).toHaveBeenCalledTimes(1);
    });

    first.resolve("第一条");
    await expect(firstTranslation).resolves.toBe("第一条");
    await expect(secondTranslation).resolves.toBe("第二条");
    expect(translate).toHaveBeenCalledTimes(2);
  });

  it("requires a user-triggered download for a missing pair", async () => {
    installAI(
      vi.fn(async () => ({
        detect: vi
          .fn()
          .mockResolvedValue([{ detectedLanguage: "es", confidence: 1 }])
      })),
      vi.fn(async () => ({
        translate: vi.fn(async (text: string) => text)
      })),
      "downloadable"
    );

    const engine = new BrowserTranslationEngine();
    await engine.prepareCore();
    await expect(engine.translate("hola", "es", "zh")).rejects.toBeInstanceOf(
      LanguagePackRequiredError
    );
  });
});

interface MonitorOptions {
  monitor?: (monitor: ModelDownloadMonitor) => void;
}

interface TranslatorCreateOptions extends MonitorOptions {
  sourceLanguage: string;
  targetLanguage: string;
}

function installAI(
  detectorCreate: LanguageDetectorFactory["create"],
  translatorCreate: TranslatorFactory["create"],
  extraPairAvailability: "available" | "downloadable" = "available"
): void {
  const detectorFactory: LanguageDetectorFactory = {
    availability: vi.fn(async (): Promise<ModelAvailability> => "available"),
    create: detectorCreate
  };
  const translatorFactory: TranslatorFactory = {
    availability: vi.fn(
      async ({ sourceLanguage }): Promise<ModelAvailability> =>
        ["en", "zh"].includes(sourceLanguage)
          ? "available"
          : extraPairAvailability
    ),
    create: translatorCreate
  };
  vi.stubGlobal("LanguageDetector", detectorFactory);
  vi.stubGlobal("Translator", translatorFactory);
}

function emitProgress(
  attachMonitor: ((monitor: ModelDownloadMonitor) => void) | undefined,
  loaded: number
): void {
  if (!attachMonitor) {
    return;
  }
  const monitor = new EventTarget();
  attachMonitor(monitor as ModelDownloadMonitor);
  const event = new Event("downloadprogress");
  Object.assign(event, { loaded });
  monitor.dispatchEvent(event);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}
