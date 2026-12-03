import { proseWithoutLinks } from "./links";
import { languages, type Language } from "./languages";
import {
  LanguagePackRequiredError,
  UnsupportedLanguagePairError,
  type Detection,
  type TranslationEngine
} from "./translation-engine";
import { WhatsAppDomAdapter } from "./whatsapp-dom-adapter";

const CONTROL_ID = "wa-local-translator-composer-control";
const PREVIEW_ID = "wa-local-translator-preview";

export class ComposerTranslationController {
  private active = false;
  private busy = false;
  private translateButton?: HTMLButtonElement;
  private readonly keydownHandler = (event: KeyboardEvent) => {
    if (
      this.active &&
      event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      event.key === "Enter" &&
      !event.isComposing &&
      this.adapter.isComposerTarget(event.target)
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      void this.beginTranslation();
    }
  };

  constructor(
    private readonly adapter: WhatsAppDomAdapter,
    private readonly engine: TranslationEngine,
    private readonly target: Language = "en",
    private readonly mountSelectors?: (slot: HTMLElement) => void
  ) {}

  start(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    document.addEventListener("keydown", this.keydownHandler, true);
    this.ensureMounted();
  }

  stop(): void {
    this.active = false;
    document.removeEventListener("keydown", this.keydownHandler, true);
    document.getElementById(CONTROL_ID)?.remove();
    this.closePreview();
  }

  ensureMounted(): void {
    if (!this.active || document.getElementById(CONTROL_ID)) {
      return;
    }

    const slot = document.createElement("div");
    slot.id = CONTROL_ID;
    slot.className = "wa-lt-composer-slot";
    slot.dataset.waLocalTranslator = "composer-control";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "wa-lt-button wa-lt-translate-button";
    button.textContent = `译成${languages[this.target]}`;
    button.title = `翻译为${languages[this.target]}并预览（Ctrl+Enter）`;
    button.addEventListener("click", () => {
      void this.beginTranslation();
    });
    this.mountSelectors?.(slot);
    slot.append(button);

    if (this.adapter.insertComposerControl(slot)) {
      this.translateButton = button;
    }
  }

  async beginTranslation(): Promise<void> {
    if (!this.active || this.busy) {
      return;
    }

    const original = this.adapter.readComposerText();
    if (!original) {
      this.showToast("请先输入要翻译的内容。", true);
      return;
    }

    if (!proseWithoutLinks(original)) {
      this.renderPreview(original, original);
      return;
    }

    this.setBusy(true);
    try {
      const detection = await this.engine.detect(original);
      if (!this.active) return;
      if (!detection) {
        throw new Error("无法识别草稿语言，请修改后重试。");
      }
      await this.translateWithDetection(original, detection);
    } catch (error) {
      if (this.active) this.showToast(humanizeError(error), true);
    } finally {
      this.setBusy(false);
    }
  }

  private async translateWithDetection(
    original: string,
    detection: Detection
  ): Promise<void> {
    const source = detection.language;
    if (source === this.target) {
      this.renderPreview(original, original);
      return;
    }

    try {
      const translated = await this.engine.translate(original, source, this.target);
      if (this.active) this.renderPreview(original, translated);
    } catch (error) {
      if (!this.active) return;
      if (error instanceof LanguagePackRequiredError) {
        this.renderLanguagePackPreview(original, source);
        return;
      }
      if (error instanceof UnsupportedLanguagePairError) {
        throw new Error(`暂不支持 ${source} → ${languages[this.target]}。`);
      }
      throw error;
    }
  }

  private renderLanguagePackPreview(
    original: string,
    sourceLanguage: string
  ): void {
    const panel = this.createPreviewShell(
      "需要下载本地语言包",
      original
    );
    const status = document.createElement("div");
    status.className = "wa-lt-preview__status";
    status.textContent = `首次使用 ${sourceLanguage} → ${languages[this.target]}，需要先下载语言包。`;

    const actions = this.actionsContainer();
    const cancel = this.secondaryButton("取消", () => this.closePreview());
    const download = this.primaryButton("下载并继续", async () => {
      download.disabled = true;
      download.textContent = "等待浏览器下载…";
      try {
        await this.engine.preparePair(
          sourceLanguage,
          this.target,
          (progress) => {
            download.textContent = `下载 ${Math.round(progress.loaded * 100)}%`;
          }
        );
        const translated = await this.engine.translate(
          original,
          sourceLanguage,
          this.target
        );
        if (this.active && panel.isConnected) this.renderPreview(original, translated);
      } catch (error) {
        status.textContent = humanizeError(error);
        status.classList.add("wa-lt-status--error");
        download.disabled = false;
        download.textContent = "重试下载";
      }
    });

    actions.append(cancel, download);
    panel.append(status, actions);
  }

  private renderPreview(original: string, translated: string): void {
    const composer = this.adapter.findComposer();
    const panel = this.createPreviewShell(`${languages[this.target]}预览`, original);
    const textarea = document.createElement("textarea");
    textarea.className = "wa-lt-preview__textarea";
    textarea.value = translated;
    textarea.setAttribute("aria-label", `可编辑的${languages[this.target]}译文`);

    const status = document.createElement("div");
    status.className = "wa-lt-preview__status";
    status.textContent = "确认前可编辑译文；不会自动发送。";

    const actions = this.actionsContainer();
    const cancel = this.secondaryButton("返回修改", () =>
      this.closePreview()
    );
    const confirm = this.primaryButton(`确认发送${languages[this.target]}`, async () => {
      const finalText = textarea.value.trim();
      if (!finalText) {
        status.textContent = `${languages[this.target]}译文不能为空。`;
        status.classList.add("wa-lt-status--error");
        return;
      }
      if (!composer || this.adapter.findComposer() !== composer || this.adapter.readComposerText() !== original) {
        status.textContent = "原草稿已变化，请返回后重新翻译。";
        status.classList.add("wa-lt-status--error");
        return;
      }

      confirm.disabled = true;
      confirm.textContent = "正在发送…";
      const replaced = await this.adapter.replaceComposerText(finalText);
      await nextDomTurn();
      if (!panel.isConnected || !this.active) return;
      if (!replaced || this.adapter.findComposer() !== composer || this.adapter.readComposerText() !== finalText) {
        status.textContent = "无法安全替换草稿，未执行发送。";
        status.classList.add("wa-lt-status--error");
        confirm.disabled = false;
        confirm.textContent = "重试发送";
        return;
      }

      if (!this.adapter.clickSendButton()) {
        this.closePreview();
        this.showToast(`${languages[this.target]}已填入输入框，请点击 WhatsApp 发送按钮。`);
        return;
      }
      this.closePreview();
    });

    actions.append(cancel, confirm);
    panel.append(textarea, status, actions);
    textarea.focus();
    textarea.select();
  }

  private createPreviewShell(titleText: string, original: string): HTMLElement {
    this.closePreview();
    const panel = document.createElement("section");
    panel.id = PREVIEW_ID;
    panel.className = "wa-lt-preview";
    panel.dataset.waLocalTranslator = "preview";

    const title = document.createElement("div");
    title.className = "wa-lt-preview__title";
    title.textContent = titleText;

    const originalLabel = document.createElement("div");
    originalLabel.className = "wa-lt-label";
    originalLabel.textContent = "原文";

    const originalText = document.createElement("div");
    originalText.className = "wa-lt-preview__original";
    originalText.textContent = original;

    panel.append(title, originalLabel, originalText);
    document.body.append(panel);
    return panel;
  }

  private actionsContainer(): HTMLElement {
    const actions = document.createElement("div");
    actions.className = "wa-lt-preview__actions";
    return actions;
  }

  private primaryButton(
    label: string,
    action: () => void | Promise<void>
  ): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wa-lt-button";
    button.textContent = label;
    button.addEventListener("click", () => {
      void action();
    });
    return button;
  }

  private secondaryButton(
    label: string,
    action: () => void
  ): HTMLButtonElement {
    const button = this.primaryButton(label, action);
    button.classList.add("wa-lt-button--secondary");
    return button;
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    if (this.translateButton) {
      this.translateButton.disabled = busy;
      this.translateButton.textContent = busy ? "翻译中…" : `译成${languages[this.target]}`;
    }
  }

  private closePreview(): void {
    document.getElementById(PREVIEW_ID)?.remove();
  }

  private showToast(message: string, error = false): void {
    document.querySelector(".wa-lt-toast")?.remove();
    const toast = document.createElement("div");
    toast.className = `wa-lt-toast${error ? " wa-lt-toast--error" : ""}`;
    toast.dataset.waLocalTranslator = "toast";
    toast.textContent = message;
    document.body.append(toast);
    window.setTimeout(() => toast.remove(), 4200);
  }
}

function nextDomTurn(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function humanizeError(error: unknown): string {
  return error instanceof Error ? error.message : "翻译失败，请重试。";
}
