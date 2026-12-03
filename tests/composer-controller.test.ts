import { beforeEach, describe, expect, it, vi } from "vitest";
import { ComposerTranslationController } from "../src/composer-controller";
import type { TranslationEngine } from "../src/translation-engine";
import { WhatsAppDomAdapter } from "../src/whatsapp-dom-adapter";

describe("ComposerTranslationController", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <footer>
        <div contenteditable="true" role="textbox" data-tab="10">你好，今天几点见？</div>
        <div><button data-testid="compose-btn-send">Send</button></div>
      </footer>
    `;
  });

  it("shows an editable preview and sends only after confirmation", async () => {
    const send = document.querySelector<HTMLButtonElement>(
      '[data-testid="compose-btn-send"]'
    )!;
    const sendClick = vi.spyOn(send, "click");
    const controller = new ComposerTranslationController(
      new WhatsAppDomAdapter(),
      fakeEngine()
    );
    controller.start();

    document
      .querySelector<HTMLButtonElement>(".wa-lt-translate-button")
      ?.click();
    await flushAsync();

    const textarea = document.querySelector<HTMLTextAreaElement>(
      ".wa-lt-preview__textarea"
    );
    expect(textarea?.value).toBe("Hello, what time shall we meet today?");
    expect(
      document.querySelector<HTMLElement>('[role="textbox"]')?.textContent
    ).toBe("你好，今天几点见？");
    expect(sendClick).not.toHaveBeenCalled();

    textarea!.value = "Hello, when shall we meet today?";
    findButton("确认发送英文").click();
    await flushAsync();

    await vi.waitFor(() => expect(sendClick).toHaveBeenCalledOnce());
    expect(new WhatsAppDomAdapter().readComposerText()).toBe(
      "Hello, when shall we meet today?"
    );
    expect(document.querySelector(".wa-lt-preview")).toBeNull();
  });

  it("keeps the original draft when preview is cancelled", async () => {
    const send = document.querySelector<HTMLButtonElement>(
      '[data-testid="compose-btn-send"]'
    )!;
    const sendClick = vi.spyOn(send, "click");
    const adapter = new WhatsAppDomAdapter();
    const controller = new ComposerTranslationController(
      adapter,
      fakeEngine()
    );
    controller.start();

    document
      .querySelector<HTMLButtonElement>(".wa-lt-translate-button")
      ?.click();
    await flushAsync();
    findButton("返回修改").click();

    expect(adapter.readComposerText()).toBe("你好，今天几点见？");
    expect(sendClick).not.toHaveBeenCalled();
    expect(document.querySelector(".wa-lt-preview")).toBeNull();
  });

  it("opens the preview with Ctrl+Enter but leaves plain Enter untouched", async () => {
    const controller = new ComposerTranslationController(
      new WhatsAppDomAdapter(),
      fakeEngine()
    );
    controller.start();
    const composer = document.querySelector<HTMLElement>('[role="textbox"]')!;

    const plainEnter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true
    });
    composer.dispatchEvent(plainEnter);
    expect(plainEnter.defaultPrevented).toBe(false);

    const shortcut = new KeyboardEvent("keydown", {
      key: "Enter",
      ctrlKey: true,
      bubbles: true,
      cancelable: true
    });
    composer.dispatchEvent(shortcut);
    expect(shortcut.defaultPrevented).toBe(true);
    await flushAsync();
    expect(document.querySelector(".wa-lt-preview")).not.toBeNull();
  });
});

function fakeEngine(): TranslationEngine {
  return {
    isSupported: () => true,
    coreAvailability: vi.fn(async () => "available" as const),
    prepareCore: vi.fn(async () => undefined),
    initializeAvailableCore: vi.fn(async () => undefined),
    detect: vi.fn(async () => ({ language: "zh", confidence: 1 })),
    pairAvailability: vi.fn(async () => "available" as const),
    preparePair: vi.fn(async () => undefined),
    translate: vi.fn(async () => "Hello, what time shall we meet today?")
  };
}

function findButton(label: string): HTMLButtonElement {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => candidate.textContent === label
  );
  if (!button) {
    throw new Error(`Button not found: ${label}`);
  }
  return button;
}

async function flushAsync(): Promise<void> {
  await new Promise((resolve) => window.setTimeout(resolve, 0));
}
