export class OnboardingBanner {
  private element?: HTMLElement;
  private message?: HTMLElement;
  private progress?: HTMLElement;
  private action?: HTMLButtonElement;

  showEnable(onEnable: () => void | Promise<void>): void {
    this.mount();
    this.setMessage("启用本地翻译并下载中英语言包。");
    this.setProgress("首次下载后可离线使用，消息不会发送到翻译服务器。");
    this.setAction("启用并下载", onEnable);
  }

  showProgress(message: string, percent?: number): void {
    this.mount();
    this.setMessage(message);
    this.setProgress(
      percent === undefined ? "正在准备…" : `下载进度 ${percent}%`
    );
    if (this.action) {
      this.action.disabled = true;
      this.action.textContent = "请稍候";
    }
  }

  showError(message: string, onRetry?: () => void | Promise<void>): void {
    this.mount();
    this.setMessage(message);
    this.setProgress("请确认使用桌面版 Chrome 138 或更高版本。");
    if (onRetry) {
      this.setAction("重试", onRetry);
    } else if (this.action) {
      this.action.remove();
      this.action = undefined;
    }
  }

  showSuccess(): void {
    this.mount();
    this.setMessage("本地翻译已启用。");
    this.setProgress("来信将译成中文；使用“译成英文”按钮发送译文。");
    if (this.action) {
      this.action.remove();
      this.action = undefined;
    }
    window.setTimeout(() => this.hide(), 2600);
  }

  hide(): void {
    this.element?.remove();
    this.element = undefined;
    this.message = undefined;
    this.progress = undefined;
    this.action = undefined;
  }

  private mount(): void {
    if (this.element?.isConnected) {
      return;
    }

    const element = document.createElement("aside");
    element.className = "wa-lt-onboarding";
    element.dataset.waLocalTranslator = "onboarding";

    const content = document.createElement("div");
    const message = document.createElement("div");
    message.className = "wa-lt-onboarding__message";
    const progress = document.createElement("div");
    progress.className = "wa-lt-onboarding__progress";
    content.append(message, progress);
    element.append(content);
    document.body.append(element);

    this.element = element;
    this.message = message;
    this.progress = progress;
  }

  private setMessage(message: string): void {
    if (this.message) {
      this.message.textContent = message;
    }
  }

  private setProgress(progress: string): void {
    if (this.progress) {
      this.progress.textContent = progress;
    }
  }

  private setAction(
    label: string,
    onAction: () => void | Promise<void>
  ): void {
    if (!this.element) {
      return;
    }
    this.action?.remove();
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wa-lt-button wa-lt-onboarding__action";
    button.textContent = label;
    button.addEventListener("click", () => {
      void onAction();
    });
    this.element.append(button);
    this.action = button;
  }
}
