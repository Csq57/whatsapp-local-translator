import { languageSelect, type Language } from "./languages";
import { ComposerTranslationController } from "./composer-controller";
import { IncomingTranslationController } from "./incoming-controller";
import { OnboardingBanner } from "./onboarding-banner";
import { loadSettings, saveLanguage, saveSettings, type ExtensionSettings } from "./settings";
import {
  BrowserTranslationEngine,
  UnsupportedBrowserError
} from "./translation-engine";
import { WhatsAppDomAdapter } from "./whatsapp-dom-adapter";

export class WhatsAppLocalTranslatorApp {
  private readonly engine = new BrowserTranslationEngine();
  private readonly adapter = new WhatsAppDomAdapter();
  private incoming!: IncomingTranslationController;
  private composer!: ComposerTranslationController;
  private settings!: ExtensionSettings;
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

    this.settings = await loadSettings();
    if (!this.settings.onboardingComplete) {
      if (this.settings.requested) {
        await this.enableLocalTranslation();
        return;
      }
      this.showEnablePrompt();
      return;
    }

    try {
      await this.engine.initializeAvailableCore();
      this.activate();
    } catch {
      this.settings.onboardingComplete = false;
      await saveSettings(this.settings);
      this.showEnablePrompt();
    }
  }

  stop(): void {
    this.active = false;
    this.observer?.disconnect();
    this.incoming?.stop();
    this.composer?.stop();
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

    const stages = new Map([
      ["语言检测", "等待浏览器报告"], ["en → zh", "等待浏览器报告"], ["zh → en", "等待语言包"]
    ]);
    const display = () => this.banner.showProgress("准备本地翻译", Array.from(
      stages, ([name, status]) => `${name}　${status}`
    ).join("\n"));
    let preparing = true;
    display();
    try {
      this.settings.requested = true;
      const saved = saveSettings(this.settings);
      await Promise.all([saved, this.engine.prepareCore(progress => {
        if (!preparing) return;
        const key = progress.kind === "detector" ? "语言检测" : `${progress.sourceLanguage} → ${progress.targetLanguage}`;
        const percent = Math.floor(progress.loaded * 100);
        const status = progress.ready ? "已就绪"
          : percent === 100 ? "下载 100%，正在初始化" : `下载 ${percent}%`;
        if (stages.get(key) !== "已就绪") stages.set(key, status);
        display();
      })]);
      this.settings.onboardingComplete = true;
      await saveSettings(this.settings);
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
    } finally {
      preparing = false;
    }
  }

  private activate(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    this.installIncoming();
    this.installComposer();
    this.scheduleUpdate();
  }

  private installIncoming(): void {
    this.incoming?.stop();
    for (const message of this.adapter.findIncomingMessages()) {
      this.adapter.removeIncomingUI(message);
      this.adapter.resetMessageState(message);
    }
    this.incoming = new IncomingTranslationController(this.adapter, this.engine, this.settings.incoming);
    this.incoming.start();
  }

  private installComposer(): void {
    this.composer?.stop();
    this.composer = new ComposerTranslationController(this.adapter, this.engine, this.settings.outgoing, slot => {
      slot.append(
        languageSelect("来信译为", this.settings.incoming, value => this.changeLanguage("incoming", value)),
        languageSelect("草稿译为", this.settings.outgoing, value => this.changeLanguage("outgoing", value))
      );
    });
    this.composer.start();
  }

  private changeLanguage(direction: "incoming" | "outgoing", value: Language): void {
    this.settings[direction] = value;
    void saveLanguage(direction, value);
    if (direction === "incoming") this.installIncoming();
    else this.installComposer();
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
