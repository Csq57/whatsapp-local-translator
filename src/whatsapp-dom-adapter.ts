import { linksIn, proseWithoutLinks } from "./links";

export type MessageTranslationState =
  | "processing"
  | "translated"
  | "skipped"
  | "awaiting-download"
  | "error"
  | "unsupported";

const MODERN_MESSAGE_SELECTOR = '[data-testid="msg-container"]';
const MESSAGE_SELECTOR = `.message-in, .message-out, ${MODERN_MESSAGE_SELECTOR}`;
const CURRENT_USER_LABEL = '[aria-label="You:"]';
const TEXT_SELECTORS = [
  '[data-testid="selectable-text"]',
  '[data-testid="msg-text"]',
  "span.selectable-text",
  ".copyable-text [dir='auto']",
  ".copyable-text [dir='ltr']",
  ".copyable-text [dir='rtl']"
];
const COMPOSER_SELECTORS = [
  'footer div[contenteditable="true"][role="textbox"]',
  'footer div[contenteditable="true"][data-tab]',
  'div[contenteditable="true"][role="textbox"][data-tab]'
];
const SEND_BUTTON_SELECTORS = [
  'footer button[data-testid="compose-btn-send"]',
  'footer button[aria-label="Send"]',
  'footer button[aria-label="发送"]',
  'footer [data-testid="send"]'
];

export class WhatsAppDomAdapter {
  findIncomingMessages(root: ParentNode = document): HTMLElement[] {
    const found = new Set<HTMLElement>();
    if (
      root instanceof HTMLElement &&
      root.matches(MESSAGE_SELECTOR) &&
      this.isIncoming(root)
    ) {
      found.add(root);
    }
    for (const element of root.querySelectorAll<HTMLElement>(
      MESSAGE_SELECTOR
    )) {
      if (this.isIncoming(element)) {
        found.add(element);
      }
    }
    return [...found];
  }

  findAllMessages(root: ParentNode = document): HTMLElement[] {
    const found = new Set<HTMLElement>();
    if (root instanceof HTMLElement && root.matches(MESSAGE_SELECTOR)) {
      found.add(root);
    }
    for (const element of root.querySelectorAll<HTMLElement>(
      MESSAGE_SELECTOR
    )) {
      found.add(element);
    }
    return [...found];
  }

  isIncoming(message: Element): boolean {
    if (message.matches(".message-in")) {
      return true;
    }
    if (
      message.matches(".message-out") ||
      !message.matches(MODERN_MESSAGE_SELECTOR)
    ) {
      return false;
    }
    return !message.querySelector(CURRENT_USER_LABEL);
  }

  extractMessageText(message: HTMLElement): string | null {
    for (const selector of TEXT_SELECTORS) {
      for (const candidate of message.querySelectorAll<HTMLElement>(selector)) {
        if (
          candidate.closest(MESSAGE_SELECTOR) !== message ||
          candidate.closest("[data-wa-local-translator]")
        ) {
          continue;
        }
        const text = this.readElementText(candidate);
        if (text) {
          return text;
        }
      }
    }
    return null;
  }

  isTranslatableText(text: string): boolean {
    return /\p{L}/u.test(proseWithoutLinks(text));
  }

  getMessageState(
    message: HTMLElement
  ): MessageTranslationState | undefined {
    return message.dataset.waLocalTranslatorState as
      | MessageTranslationState
      | undefined;
  }

  setMessageState(
    message: HTMLElement,
    state: MessageTranslationState,
    sourceLanguage?: string
  ): void {
    message.dataset.waLocalTranslatorState = state;
    if (sourceLanguage) {
      message.dataset.waLocalTranslatorSource = sourceLanguage;
    } else {
      delete message.dataset.waLocalTranslatorSource;
    }
  }

  resetMessageState(message: HTMLElement): void {
    delete message.dataset.waLocalTranslatorState;
    delete message.dataset.waLocalTranslatorSource;
  }

  resetAwaitingLanguage(sourceLanguage: string): void {
    for (const message of this.findIncomingMessages()) {
      if (
        message.dataset.waLocalTranslatorState === "awaiting-download" &&
        message.dataset.waLocalTranslatorSource === sourceLanguage
      ) {
        this.resetMessageState(message);
      }
    }
  }

  removeIncomingUI(message: HTMLElement): void {
    message
      .querySelector('[data-wa-local-translator="incoming"]')
      ?.remove();
  }

  renderIncomingLoading(message: HTMLElement, text = "正在识别语言…"): void {
    const container = this.ensureIncomingContainer(message);
    container.replaceChildren(this.statusElement(text));
  }

  renderIncomingTranslation(
    message: HTMLElement,
    translatedText: string,
    targetLabel = "中文"
  ): void {
    const container = this.ensureIncomingContainer(message);
    const label = document.createElement("span");
    label.className = "wa-lt-label";
    label.textContent = targetLabel;

    const translation = document.createElement("span");
    let offset = 0;
    for (const link of linksIn(translatedText)) {
      if (!/^https?:\/\//i.test(link.raw)) continue;
      const anchor = document.createElement("a");
      anchor.textContent = link.raw;
      anchor.setAttribute("href", link.raw);
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      translation.append(translatedText.slice(offset, link.index), anchor);
      offset = link.lastIndex;
    }
    translation.append(translatedText.slice(offset));
    container.replaceChildren(label, translation);
  }

  renderIncomingStatus(
    message: HTMLElement,
    text: string,
    options?: {
      error?: boolean;
      actionLabel?: string;
      onAction?: () => void | Promise<void>;
    }
  ): void {
    const container = this.ensureIncomingContainer(message);
    const status = this.statusElement(text, options?.error);
    const children: Node[] = [status];

    if (options?.actionLabel && options.onAction) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wa-lt-inline-action";
      button.textContent = options.actionLabel;
      button.addEventListener("click", () => {
        void options.onAction?.();
      });
      children.push(button);
    }

    container.replaceChildren(...children);
  }

  setInlineActionBusy(
    message: HTMLElement,
    label: string,
    disabled = true
  ): void {
    const button = message.querySelector<HTMLButtonElement>(
      '[data-wa-local-translator="incoming"] .wa-lt-inline-action'
    );
    if (button) {
      button.disabled = disabled;
      button.textContent = label;
    }
  }

  findComposer(): HTMLElement | null {
    for (const selector of COMPOSER_SELECTORS) {
      const composer = document.querySelector<HTMLElement>(selector);
      if (composer) {
        return composer;
      }
    }
    return null;
  }

  readComposerText(): string {
    const composer = this.findComposer();
    return composer ? this.readElementText(composer) : "";
  }

  isComposerTarget(target: EventTarget | null): boolean {
    const composer = this.findComposer();
    return Boolean(
      composer &&
        target instanceof Node &&
        (target === composer || composer.contains(target))
    );
  }

  insertComposerControl(control: HTMLElement): boolean {
    const composer = this.findComposer();
    if (!composer) {
      return false;
    }

    const footer = composer.closest("footer") ?? composer.parentElement;
    if (!footer) {
      return false;
    }

    const sendButton = this.findSendButton();
    const sendSlot = sendButton?.parentElement;
    if (sendSlot?.parentElement) {
      sendSlot.parentElement.insertBefore(control, sendSlot);
    } else {
      footer.append(control);
    }
    return true;
  }

  async replaceComposerText(text: string): Promise<boolean> {
    const composer = this.findComposer();
    if (!composer) {
      return false;
    }

    if (composer.dataset.lexicalEditor === "true") {
      return this.pasteIntoLexical(composer, text);
    }
    composer.focus();
    let inserted = false;
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(composer);
      selection.removeAllRanges();
      selection.addRange(range);
      if (typeof document.execCommand === "function") {
        inserted = document.execCommand("insertText", false, text);
      }
      selection.removeAllRanges();
    }

    if (!inserted) {
      composer.replaceChildren();
      const lines = text.split("\n");
      lines.forEach((line, index) => {
        if (index > 0) {
          composer.append(document.createElement("br"));
        }
        composer.append(document.createTextNode(line));
      });

      const event =
        typeof InputEvent === "function"
          ? new InputEvent("input", {
              bubbles: true,
              inputType: "insertText",
              data: text
            })
          : new Event("input", { bubbles: true });
      composer.dispatchEvent(event);
    }
    return normalizeText(this.readElementText(composer)) === normalizeText(text);
  }

  private async pasteIntoLexical(composer: HTMLElement, text: string): Promise<boolean> {
    const original = this.readElementText(composer);
    composer.focus();
    // Returning focus from the preview restores Lexical's old caret asynchronously.
    await new Promise<void>(resolve => window.setTimeout(resolve, 0));
    if (document.activeElement !== composer || this.readElementText(composer) !== original) return false;
    document.execCommand("selectAll");
    // Lexical synchronizes its model selection on the browser's selectionchange.
    await new Promise<void>(resolve => window.setTimeout(resolve, 0));
    const selection = window.getSelection();
    if (
      this.findComposer() !== composer || document.activeElement !== composer ||
      !selection || !composer.contains(selection.anchorNode) ||
      !composer.contains(selection.focusNode) || normalizeText(selection.toString()) !== original ||
      this.readElementText(composer) !== original
    ) return false;

    const data = new DataTransfer();
    data.setData("text/plain", text);
    composer.dispatchEvent(new ClipboardEvent("paste", {
      bubbles: true, cancelable: true, clipboardData: data
    }));
    await new Promise<void>(resolve => window.setTimeout(resolve, 0));
    return this.findComposer() === composer && this.readElementText(composer) === text;
  }

  clickSendButton(): boolean {
    const button = this.findSendButton();
    if (!button) {
      return false;
    }
    button.click();
    return true;
  }

  private findSendButton(): HTMLElement | null {
    for (const selector of SEND_BUTTON_SELECTORS) {
      const button = document.querySelector<HTMLElement>(selector);
      if (button) {
        return button;
      }
    }

    const icon = document.querySelector<HTMLElement>(
      'footer [data-icon="send"]'
    );
    return icon?.closest<HTMLElement>('button, [role="button"]') ?? null;
  }

  private ensureIncomingContainer(message: HTMLElement): HTMLElement {
    const existing = message.querySelector<HTMLElement>(
      '[data-wa-local-translator="incoming"]'
    );
    if (existing) {
      return existing;
    }

    const container = document.createElement("div");
    container.dataset.waLocalTranslator = "incoming";
    const anchor =
      message.querySelector<HTMLElement>(".copyable-text") ??
      this.findMessageTextElement(message)?.parentElement ??
      message;
    anchor.append(container);
    return container;
  }

  private findMessageTextElement(message: HTMLElement): HTMLElement | null {
    for (const selector of TEXT_SELECTORS) {
      const candidate = message.querySelector<HTMLElement>(selector);
      if (candidate && !candidate.closest("[data-wa-local-translator]")) {
        return candidate;
      }
    }
    return null;
  }

  private statusElement(text: string, error = false): HTMLElement {
    const status = document.createElement("span");
    status.className = `wa-lt-status${error ? " wa-lt-status--error" : ""}`;
    status.textContent = text;
    return status;
  }

  private readElementText(element: HTMLElement): string {
    const innerText =
      typeof element.innerText === "string" ? element.innerText : "";
    const text = innerText || extractTextWithBreaks(element);
    return normalizeText(text);
  }
}

function extractTextWithBreaks(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? "";
  }
  if (!(node instanceof HTMLElement)) {
    return "";
  }
  if (node.dataset.waLocalTranslator !== undefined) {
    return "";
  }
  if (node.tagName === "BR") {
    return "\n";
  }

  let text = "";
  for (const child of node.childNodes) {
    text += extractTextWithBreaks(child);
  }
  if (
    ["DIV", "P"].includes(node.tagName) &&
    node.nextSibling &&
    !text.endsWith("\n")
  ) {
    text += "\n";
  }
  return text;
}

function normalizeText(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
