import { ComposerTranslationController } from "./composer-controller";
import { IncomingTranslationController } from "./incoming-controller";
import { OnboardingBanner } from "./onboarding-banner";
import { loadSettings, saveSettings } from "./settings";
import {
  BrowserTranslationEngine,
  UnsupportedBrowserError
} from "./translation-engine";
import { WhatsAppDomAdapter } from "./whatsapp-dom-adapter";

export class WhatsAppLocalTranslatorApp {
  private readonly engine = new BrowserTranslationEngine();
  private readonly adapter = new WhatsAppDomAdapter();
  private readonly incoming = new IncomingTranslationController(
    this.adapter,
    this.engine
  );
  private readonly composer = new ComposerTranslationController(
    this.adapter,
    this.engine
  );
  private readonly banner = new OnboardingBanner();
  private observer?: MutationObserver;
  private active = false;
  private updateScheduled = false;

  async start(): Promise<void> {
    if (!document.body) {
      await new Promise<void>((resolve) => {
        document.addEventListener("DOMContentLoaded", () => resolve(), {
          once: true
        });
      });
    }

    this.observePage();
    if (!this.engine.isSupported()) {
      this.banner.showError(
        "当前浏览器不支持本地翻译。请升级到桌面版 Chrome 138+。"
      );
      return;
    }

    const settings = await loadSettings();
    if (!settings.onboardingComplete) {
      this.showEnablePrompt();
      return;
    }

    try {
      await this.engine.initializeAvailableCore();
      this.activate();
    } catch {
      await saveSettings({ onboardingComplete: false });
      this.showEnablePrompt();
    }
  }

  stop(): void {
    this.active = false;
    this.observer?.disconnect();
    this.incoming.stop();
    this.composer.stop();
    this.banner.hide();
  }

  private showEnablePrompt(): void {
    this.banner.showEnable(async () => {
      await this.enableLocalTranslation();
    });
  }

  private async enableLocalTranslation(): Promise<void> {
    if (!this.engine.isSupported()) {
      this.banner.showError(
        "当前浏览器不支持本地翻译。请升级到桌面版 Chrome 138+。"
      );
      return;
    }

    this.banner.showProgress("正在下载本地翻译组件…", 0);
    try {
      await this.engine.prepareCore((progress) => {
        const part =
          progress.kind === "detector"
            ? "语言检测"
            : `${progress.sourceLanguage} → ${progress.targetLanguage}`;
        this.banner.showProgress(
          `正在准备 ${part}…`,
          Math.round(progress.loaded * 100)
        );
      });
      await saveSettings({ onboardingComplete: true });
      this.activate();
      this.banner.showSuccess();
    } catch (error) {
      const message =
        error instanceof UnsupportedBrowserError
          ? error.message
          : `本地组件准备失败：${humanizeError(error)}`;
      this.banner.showError(message, async () => {
        await this.enableLocalTranslation();
      });
    }
  }

  private activate(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    this.incoming.start();
    this.composer.start();
    this.scheduleUpdate();
  }

  private observePage(): void {
    this.observer?.disconnect();
    this.observer = new MutationObserver(() => this.scheduleUpdate());
    this.observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  private scheduleUpdate(): void {
    if (!this.active || this.updateScheduled) {
      return;
    }
    this.updateScheduled = true;
    queueMicrotask(() => {
      this.updateScheduled = false;
      this.composer.ensureMounted();
      this.incoming.scan();
    });
  }
}

function humanizeError(error: unknown): string {
  return error instanceof Error ? error.message : "未知错误";
}

if (window.top === window) {
  const app = new WhatsAppLocalTranslatorApp();
  void app.start();
}
