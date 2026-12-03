# AI 辅助安装

本指南适用于能操作用户本机文件的助手。远程沙箱中准备的目录无法由用户电脑上的 Chrome 加载。仅支持桌面 Google Chrome 138+ 的 WhatsApp Web。

## 准备已构建文件

1. 在用户电脑上选择一个可写、长期保留的目录，例如用户文档目录。先检查是否已安装。已有完整的相同版本时，直接复用并核对文件。若路径已有其他内容，选择新的空目录。
2. 有 Git 时，在选定的父目录运行以下命令。安装不需要 Node.js、npm、管理员权限或翻译密钥。

   ```sh
   git clone --depth 1 --branch v0.2.1 https://github.com/Csq57/whatsapp-local-translator.git whatsapp-local-translator
   ```

   没有 Git 时，下载 [发布 ZIP](https://github.com/Csq57/whatsapp-local-translator/releases/download/v0.2.1/whatsapp-local-translator-v0.2.1.zip) 和同一发布中的 [SHA256SUMS.txt](https://github.com/Csq57/whatsapp-local-translator/releases/download/v0.2.1/SHA256SUMS.txt)。用系统 SHA-256 工具核对 ZIP，匹配后解压到长期目录。

3. 找到 `extension/manifest.json`，核对版本为 `0.2.1`、权限为 `storage`、匹配站点为 `https://web.whatsapp.com/*`，且同目录有非空的 `content.js`、`content.css`。向用户给出这个 **extension 文件夹的绝对路径**。

## 交给用户完成 Chrome 确认

请用户在桌面 Chrome 打开 `chrome://extensions`，启用开发者模式，点「加载已解压的扩展程序」，选择上述绝对路径。安装成功后会看到「WhatsApp 本地翻译助手」。若组织策略禁用了开发者模式，应告知用户这个阻碍。

请用户自行登录或刷新 WhatsApp Web，点击「启用并下载」，等待各组件依次显示已就绪，当前页会自动启用。可在聊天中分别选择来信和草稿目标语言。用「你好，明天几点见？」作为草稿，点「译成英文」，检查只有一份英文预览，再点「返回修改」。无需发送消息或向助手展示聊天记录。分别说明已完成的文件准备、用户确认的扩展加载和实际译文预览。
