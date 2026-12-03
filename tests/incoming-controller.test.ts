import { beforeEach, describe, expect, it, vi } from "vitest";
import { IncomingTranslationController } from "../src/incoming-controller";
import {
  LanguagePackRequiredError,
  type TranslationEngine
} from "../src/translation-engine";
import { WhatsAppDomAdapter } from "../src/whatsapp-dom-adapter";

describe("IncomingTranslationController", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div data-testid="msg-container" id="incoming">
        <div class="copyable-text">
          <span data-testid="selectable-text">Hello</span>
        </div>
      </div>
      <div data-testid="msg-container" id="outgoing">
        <span aria-label="You:">You:</span>
        <div class="copyable-text">
          <span data-testid="selectable-text">Hello</span>
        </div>
      </div>
    `;
  });

  it("adds one Chinese translation under incoming text only", async () => {
    const engine = fakeEngine();
    engine.detect = vi.fn(async () => ({ language: "en", confidence: 1 }));
    engine.translate = vi.fn(async () => "你好");
    const controller = new IncomingTranslationController(
      new WhatsAppDomAdapter(),
      engine
    );

    controller.start();
    await flushAsync();
    controller.scan();
    await flushAsync();

    expect(
      document.querySelectorAll(
        '#incoming [data-wa-local-translator="incoming"]'
      )
    ).toHaveLength(1);
    expect(document.querySelector("#incoming")?.textContent).toContain("你好");
    expect(
      document.querySelector(
        '#outgoing [data-wa-local-translator="incoming"]'
      )
    ).toBeNull();
    expect(engine.translate).toHaveBeenCalledTimes(1);
  });

  it("skips messages already written in simplified Chinese", async () => {
    const engine = fakeEngine();
    engine.detect = vi.fn(async () => ({ language: "zh", confidence: 1 }));
    const controller = new IncomingTranslationController(
      new WhatsAppDomAdapter(),
      engine
    );

    controller.start();
    await flushAsync();

    expect(
      document.querySelector(
        '#incoming [data-wa-local-translator="incoming"]'
      )
    ).toBeNull();
    expect(engine.translate).not.toHaveBeenCalled();
  });

  it("downloads a new language pair after an explicit click and retries", async () => {
    let prepared = false;
    const engine = fakeEngine();
    engine.detect = vi.fn(async () => ({ language: "es", confidence: 1 }));
    engine.translate = vi.fn(async () => {
      if (!prepared) {
        throw new LanguagePackRequiredError("es", "zh");
      }
      return "你好";
    });
    engine.preparePair = vi.fn(async () => {
      prepared = true;
    });
    const controller = new IncomingTranslationController(
      new WhatsAppDomAdapter(),
      engine
    );

    controller.start();
    await flushAsync();
    const download = document.querySelector<HTMLButtonElement>(
      "#incoming .wa-lt-inline-action"
    );
    expect(download?.textContent).toBe("下载并翻译");
    download?.click();
    await flushAsync();
    await flushAsync();

    expect(engine.preparePair).toHaveBeenCalledWith(
      "es",
      "zh",
      expect.any(Function)
    );
    expect(document.querySelector("#incoming")?.textContent).toContain("你好");
  });
});

function fakeEngine(): TranslationEngine {
  return {
    isSupported: () => true,
    coreAvailability: vi.fn(async () => "available" as const),
    prepareCore: vi.fn(async () => undefined),
    initializeAvailableCore: vi.fn(async () => undefined),
    detect: vi.fn(async () => ({ language: "en", confidence: 1 })),
    pairAvailability: vi.fn(async () => "available" as const),
    preparePair: vi.fn(async () => undefined),
    translate: vi.fn(async (text: string) => text)
  };
}

async function flushAsync(): Promise<void> {
  await new Promise((resolve) => window.setTimeout(resolve, 0));
}
