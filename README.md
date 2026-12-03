# WhatsApp 本地翻译助手

在桌面 Chrome 的 WhatsApp Web 聊天时，在原文下方阅读译文，并预览自己的回复。聊天输入框旁的「来信译为」和「草稿译为」可以分别选择 19 种目标语言，默认是简体中文和英文。翻译使用 Chrome 的本地模型，无需翻译账号或 API 密钥。

## 让 AI 帮你安装

把下面这句话发给**能操作你电脑文件**的 Codex 或其他 AI 助手：

> 帮我在这台电脑上安装 https://github.com/Csq57/whatsapp-local-translator 。请按仓库的 AGENTS.md 准备已构建的扩展，告诉我在 Chrome 里选择哪个文件夹，并引导我用一条草稿验证翻译。

AI 可以下载并检查文件。你在桌面 Chrome 138+ 打开 `chrome://extensions`，启用「开发者模式」，点击「加载已解压的扩展程序」，选中 AI 给出的 **extension** 文件夹。保留该文件夹，Chrome 之后仍会从这里加载。

## 自己安装

1. 在 [v0.2.0 下载页](https://github.com/Csq57/whatsapp-local-translator/releases/tag/v0.2.0) 下载 **whatsapp-local-translator-v0.2.0.zip**，解压到长期保留的位置。
2. 按上面的 Chrome 步骤加载解压后的 `extension` 文件夹。这一层里能直接看到 `manifest.json`。
3. 打开或刷新 [WhatsApp Web](https://web.whatsapp.com/)，自行登录，点击「启用并下载」。首次下载模型需要联网。面板分别显示语言检测和两个翻译方向的状态，百分比来自 Chrome。全部就绪后当前页面会自动启用。
4. 在自己的聊天中输入「你好，明天几点见？」，点击「译成英文」。看到英文预览后点「返回修改」，原草稿应仍在输入框内。普通 Enter 保留 WhatsApp 的发送行为。

## 聊天时怎么用

- **来信**　已显示在页面上的外语文字消息会自动识别语言并译成你选择的语言。新语言首次出现时，按消息下的「下载并翻译」。可用语言对取决于当前 Chrome 的本地模型。
- **回复**　点击「译成英文」或按 `Ctrl+Enter` 打开可编辑预览，点击「确认发送英文」才会通过该预览发送。这是默认英文目标下的按钮名称。切换「草稿译为」后，按钮和预览会显示对应语言。额外语言包首次使用时可按提示下载。
- **链接**　来信和草稿中的网址按原文保留，大小写、编码、查询参数和片段均保留。
- **隐私**　扩展只在 WhatsApp Web 运行，仅使用 `storage` 保存启用状态和两项语言偏好。翻译缓存位于当前标签页内存，刷新即清除。扩展不会将消息提交给翻译服务。

## 遇到问题

| 现象 | 处理方式 |
| --- | --- |
| Chrome 提示缺少清单文件 | 选择包含 `manifest.json`、`content.js` 和 `content.css` 的那一层文件夹。 |
| 页面没有翻译按钮 | 确认扩展已启用，刷新 WhatsApp Web 并打开文字聊天。WhatsApp 页面结构更新也可能影响按钮识别。 |
| 提示模型不可用或下载失败 | 确认使用桌面 Chrome 138+，联网并重试。浏览器需要提供 LanguageDetector 和 Translator，具体语言对也须可用。 |

更新时，将新版 `extension` 里的文件复制到原安装位置，在扩展管理页点击「重新加载」，再刷新 WhatsApp Web。卸载时在同一页移除扩展，即可删除安装目录。本版仅处理网页中已渲染的文字，不处理语音、图片、手机 App 或桌面客户端。

## 从源码构建

维护者可在仓库根目录使用 Node.js 22.23 和 npm 运行：

```sh
npm ci
npm run typecheck
npm test
npm run build
```

构建输出在 `extension/`。普通安装直接使用已构建文件即可。
