import { languages, type Language } from "./languages";
import {
  LanguagePackRequiredError,
  UnsupportedLanguagePairError,
  type TranslationEngine
} from "./translation-engine";
import { WhatsAppDomAdapter } from "./whatsapp-dom-adapter";

export class IncomingTranslationController {
  private active = false;

  constructor(
    private readonly adapter: WhatsAppDomAdapter,
    private readonly engine: TranslationEngine,
    private readonly target: Language = "zh"
  ) {}

  start(): void {
    this.active = true;
    this.scan();
  }

  stop(): void {
    this.active = false;
  }

  scan(root: ParentNode = document): void {
    if (!this.active) {
      return;
    }
    for (const message of this.adapter.findIncomingMessages(root)) {
      if (!this.adapter.getMessageState(message)) {
        void this.process(message);
      }
    }
  }

  private async process(message: HTMLElement): Promise<void> {
    if (
      !this.active ||
      !message.isConnected ||
      this.adapter.getMessageState(message)
    ) {
      return;
    }

    const text = this.adapter.extractMessageText(message);
    if (!text || !this.adapter.isTranslatableText(text)) {
      this.adapter.setMessageState(message, "skipped");
      return;
    }

    this.adapter.setMessageState(message, "processing");
    this.adapter.renderIncomingLoading(message);

    try {
      const detection = await this.engine.detect(text);
      if (!this.active) return;
      if (!detection) {
        this.renderRetry(message, "无法识别这条消息的语言。");
        return;
      }

      const source = detection.language;
      if (source === this.target) {
        this.adapter.removeIncomingUI(message);
        this.adapter.setMessageState(message, "skipped", source);
        return;
      }

      this.adapter.renderIncomingLoading(
        message,
        `正在将 ${source} 翻译成${languages[this.target]}…`
      );
      try {
        const translated = await this.engine.translate(text, source, this.target);
        if (!this.active || !message.isConnected) {
          return;
        }
        this.adapter.renderIncomingTranslation(message, translated, languages[this.target]);
        this.adapter.setMessageState(message, "translated", source);
      } catch (error) {
        if (!this.active) return;
        if (error instanceof LanguagePackRequiredError) {
          this.renderLanguagePackAction(message, source);
          return;
        }
        if (error instanceof UnsupportedLanguagePairError) {
          this.adapter.renderIncomingStatus(
            message,
            `暂不支持 ${source} → ${languages[this.target]}。`,
            { error: true }
          );
          this.adapter.setMessageState(message, "unsupported", source);
          return;
        }
        throw error;
      }
    } catch (error) {
      if (!this.active) return;
      this.renderRetry(message, humanizeError(error));
    }
  }

  private renderLanguagePackAction(
    message: HTMLElement,
    sourceLanguage: string
  ): void {
    this.adapter.setMessageState(
      message,
      "awaiting-download",
      sourceLanguage
    );
    this.adapter.renderIncomingStatus(
      message,
      `首次使用 ${sourceLanguage}，需要下载本地语言包。`,
      {
        actionLabel: "下载并翻译",
        onAction: async () => {
          this.adapter.setInlineActionBusy(message, "下载中…");
          try {
            await this.engine.preparePair(
              sourceLanguage,
              this.target,
              (progress) => {
                if (!this.active) return;
                this.adapter.setInlineActionBusy(
                  message,
                  `下载 ${Math.round(progress.loaded * 100)}%`
                );
              }
            );
            if (!this.active) return;
            this.adapter.resetAwaitingLanguage(sourceLanguage);
            this.scan();
          } catch (error) {
            if (!this.active) return;
            this.adapter.setMessageState(message, "error", sourceLanguage);
            this.adapter.renderIncomingStatus(
              message,
              humanizeError(error),
              {
                error: true,
                actionLabel: "重试",
                onAction: async () => {
                  this.adapter.resetMessageState(message);
                  await this.process(message);
                }
              }
            );
          }
        }
      }
    );
  }

  private renderRetry(message: HTMLElement, errorMessage: string): void {
    this.adapter.setMessageState(message, "error");
    this.adapter.renderIncomingStatus(message, errorMessage, {
      error: true,
      actionLabel: "重试",
      onAction: async () => {
        this.adapter.resetMessageState(message);
        await this.process(message);
      }
    });
  }
}

function humanizeError(error: unknown): string {
  return error instanceof Error ? error.message : "翻译失败，请重试。";
}
