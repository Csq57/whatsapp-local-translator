import { beforeEach, describe, expect, it, vi } from "vitest";
import { WhatsAppDomAdapter } from "../src/whatsapp-dom-adapter";

describe("WhatsAppDomAdapter", () => {
  const adapter = new WhatsAppDomAdapter();

  beforeEach(() => {
    document.body.innerHTML = `
      <main>
        <div class="message-in" id="incoming">
          <div class="copyable-text">
            <span class="selectable-text">Hello there</span>
          </div>
        </div>
        <div data-testid="msg-container" id="modern-incoming">
          <div class="copyable-text">
            <span data-testid="selectable-text">Modern hello</span>
          </div>
        </div>
        <div data-testid="msg-container" id="modern-outgoing">
          <span aria-label="You:">You:</span>
          <div class="copyable-text">
            <span data-testid="selectable-text">Modern own message</span>
          </div>
        </div>
        <div class="message-out" id="outgoing">
          <div class="copyable-text">
            <span class="selectable-text">你好</span>
          </div>
        </div>
      </main>
      <footer>
        <div contenteditable="true" role="textbox" data-tab="10">原始草稿</div>
        <div><button data-testid="compose-btn-send">Send</button></div>
      </footer>
    `;
  });

  it("finds only incoming messages and extracts only original text", () => {
    const messages = adapter.findIncomingMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0]?.id).toBe("incoming");
    expect(messages[1]?.id).toBe("modern-incoming");
    expect(adapter.extractMessageText(messages[0]!)).toBe("Hello there");
    expect(adapter.extractMessageText(messages[1]!)).toBe("Modern hello");
    expect(adapter.findAllMessages()).toHaveLength(4);

    adapter.renderIncomingTranslation(messages[0]!, "你好");
    expect(adapter.extractMessageText(messages[0]!)).toBe("Hello there");
    expect(
      messages[0]?.querySelector('[data-wa-local-translator="incoming"]')
        ?.textContent
    ).toContain("你好");
  });

  it("renders the exact mixed-case URL in both translated link text and destination", () => {
    const message = adapter.findIncomingMessages()[0]!;
    const url = "https://example.com/AA%2Fb?ID=Xy&Mode=A#Top";
    adapter.renderIncomingTranslation(message, "请看" + url, "中文");
    const anchor = message.querySelector('[data-wa-local-translator="incoming"] a');
    expect(anchor?.textContent).toBe(url);
    expect(anchor?.getAttribute("href")).toBe(url);
  });

  it("does not treat links or emoji-only messages as translatable", () => {
    expect(adapter.isTranslatableText("https://example.com 😀")).toBe(false);
    expect(adapter.isTranslatableText("😀🎉")).toBe(false);
    expect(adapter.isTranslatableText("Hello 😀")).toBe(true);
  });

  it("mounts a composer control before send and safely replaces the draft", async () => {
    const control = document.createElement("div");
    control.id = "control";
    expect(adapter.insertComposerControl(control)).toBe(true);
    expect(control.nextElementSibling?.querySelector("button")).not.toBeNull();

    expect(await adapter.replaceComposerText("English\nmessage")).toBe(true);
    expect(adapter.readComposerText()).toBe("English\nmessage");
  });

  it("does not dispatch a second input event after execCommand succeeds", async () => {
    const composer =
      document.querySelector<HTMLElement>('[role="textbox"]')!;
    const inputListener = vi.fn();
    composer.addEventListener("input", inputListener);
    const originalExecCommand = document.execCommand;

    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: vi.fn((_command: string, _showUi: boolean, value: string) => {
        composer.textContent = value;
        composer.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType: "insertText",
            data: value
          })
        );
        return true;
      })
    });

    try {
      expect(await adapter.replaceComposerText("Hello")).toBe(true);
      expect(adapter.readComposerText()).toBe("Hello");
      expect(inputListener).toHaveBeenCalledOnce();
    } finally {
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: originalExecCommand
      });
    }
  });

  it("clicks the native send button only when requested", () => {
    const send = document.querySelector<HTMLButtonElement>(
      '[data-testid="compose-btn-send"]'
    )!;
    const click = vi.spyOn(send, "click");
    expect(adapter.clickSendButton()).toBe(true);
    expect(click).toHaveBeenCalledOnce();
  });

  it("waits for the managed editor to restore its caret before replacing 你好", async () => {
    const composer = adapter.findComposer()!;
    composer.dataset.lexicalEditor = "true";
    composer.textContent = "你好";
    const select = (collapse: boolean) => {
      const range = document.createRange();
      range.selectNodeContents(composer);
      if (collapse) range.collapse(false);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
    };
    composer.addEventListener("focus", () => setTimeout(() => select(true), 0));
    const oldCommand = document.execCommand;
    Object.defineProperty(document, "execCommand", { configurable: true, value: (cmd: string) => {
      expect(cmd).toBe("selectAll");
      select(false);
      return true;
    } });
    vi.stubGlobal("DataTransfer", class {
      private data = new Map<string, string>();
      setData(type: string, value: string) { this.data.set(type, value); }
      getData(type: string) { return this.data.get(type); }
    });
    vi.stubGlobal("ClipboardEvent", class extends Event {
      readonly clipboardData: DataTransfer | null;
      constructor(type: string, init: ClipboardEventInit) {
        super(type, init);
        this.clipboardData = init.clipboardData ?? null;
      }
    });
    composer.addEventListener("paste", event => {
      if (window.getSelection()?.toString() === "你好") {
        composer.textContent = event.clipboardData?.getData("text/plain") ?? "";
      }
    });
    try {
      expect(await adapter.replaceComposerText("Dzień dobry")).toBe(true);
      expect(composer.textContent).toBe("Dzień dobry");
    } finally {
      Object.defineProperty(document, "execCommand", { configurable: true, value: oldCommand });
      vi.unstubAllGlobals();
    }
  });
});
