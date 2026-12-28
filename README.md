# 对话时间线 · v2.1.2

**Conversation Timeline** 为 ChatGPT 与 Gemini 网页提供时间轴、逐处搜索、跨对话收藏、原文对照、按轮导出、标注与续读，适用于 Microsoft Edge 和 Chrome。

**[从 Microsoft Edge 扩展商店安装](https://microsoftedge.microsoft.com/addons/detail/likbkmdilpnhppmjepjglegnobahphme)** · **[从 Chrome 网上应用店安装](https://chromewebstore.google.com/detail/plbppogkpcaodclgpghpboiijpbihbkc)**

固定高度的时间轴按消息顺序排列。打开或从侧栏切换 ChatGPT 对话时，时间轴自动在后台补齐当前分支的提问与回复。加载期间保留阅读位置。Gemini 的时间轴随实际加载的消息更新。

[产品网站](https://644866730.github.io/conversation-timeline-helper/) · [隐私政策](https://644866730.github.io/conversation-timeline-helper/privacy.html) · [English privacy policy](https://644866730.github.io/conversation-timeline-helper/privacy-en.html) · [使用帮助](https://644866730.github.io/conversation-timeline-helper/support.html) · [问题反馈](https://github.com/644866730/conversation-timeline-helper/issues)

## 版本记录

| 版本 | 主要变化 |
| --- | --- |
| [2.1.2](extension/docs/RELEASE_2.1.2.md) | 修复 ChatGPT 切换会话后部分回复缺失、续读偏移、前进和返回时的键盘焦点，以及收藏中心的窗口选择。 |
| [2.1.1](extension/docs/RELEASE_2.1.1.md) | 精简目录、弹窗和收藏卡片，增加 Shift 连选、行内搜索定位与收藏高亮。 |
| [2.1.0](extension/docs/RELEASE_2.1.0.md) | 重新设计目录、弹窗、设置、收藏和打印预览，更新深色及窄屏布局，保留原有权限和数据格式。 |
| [2.0.0](extension/docs/RELEASE_2.0.0.md) | 跨对话收藏、逐行对照、复制新对话上下文、分站开关和自定义快捷键。 |
| [1.16.0](extension/docs/RELEASE_1.16.0.md) | 默认搜索回复，逐处定位原文，查看代码和表格，挑选问答导出，手动标注和继续阅读。 |
| [1.12.1](extension/docs/LIVE_AUDIT.md) | 修复 Gemini 发送时的重复条目、ChatGPT 新会话识别与定位，以及代码块搜索和导出。 |
| [1.12.0](extension/docs/UPDATE_REMINDERS.md) | 按实际安装来源提醒可用更新，提供当前浏览器的更新方法，也可延后 24 小时。 |
| [1.11.2](extension/docs/FUNCTION_AUDIT.md) | 修复重复提问和延迟分配编号时的定位与收藏问题，改进多语言搜索、图片对话性能和小窗口布局。 |
| [1.11.1](extension/docs/POSITION_FIX.md) | 修复首条提问遗漏、连续跳转回弹和 Gemini 历史补载后的定位偏移。 |
| 1.11.0 | 已读取的长回复、分段正文和来源链接可完整导出。整段问答和筛选结果均支持 Markdown 与 PDF。 |
| 1.10.2 | 修复可见提问显示为非文本以及回复漏识别的问题。「导出对话」保存已加载的双方消息。 |
| 1.10.1 | 识别引用、文件和图片旁的用户输入。 |
| [1.10.0](https://github.com/644866730/conversation-timeline-helper/releases/tag/v1.10.0) | 打开或切换 ChatGPT 对话时，时间轴在后台加载当前分支的历史。加载期间保留阅读位置，目录会标明仅载入部分历史的情况。 |
| 1.9.3 | 更换紫罗兰色对话气泡图标，并在项目首页加入 Chrome 网上应用店安装入口。 |
| 1.9.2 | 调整工具栏图标，提高小尺寸下的辨识度，统一目录和设置页的图标样式。 |
| 1.9.1 | 点击远处节点时优先使用网页已有的消息坐标，近距离跳转支持中途打断。 |
| 1.9.0 | ChatGPT 时间轴可索引当前分支中尚未显示的提问和回复，支持搜索早期提问。 |
| 1.8.6 | 刷新 ChatGPT 可定位到最新一轮，包括正在思考或生成的回复。 |
| 1.8.5 | 修复长对话刷新时停在首批消息末尾的问题，手动滚动会立即结束自动定位。 |

[完整更新日志（从 1.0.0 起）](extension/CHANGELOG.md) · [GitHub Releases](https://github.com/644866730/conversation-timeline-helper/releases)

## 功能

- **跨对话整理收藏。** 在消息「…」中选择「整理收藏」，添加标题、标签或置顶。回跳地址和离线摘录分别勾选，默认关闭。点扩展图标进入「收藏中心」，按标题、标签、摘录或同一对话筛选。设置页保留 v1 星标备份，收藏中心另提供 v2 备份。
- **对照两条内容。** 从消息菜单或代码预览固定参考 A，再选择另一条「与 A 对照」。可并排查看、交换两边、查看逐行差异或回到原文。窄屏可切换 A 与 B。
- **复制新对话上下文。** 多选问答并打开预览。可只保留回复，再填写目标、已确认和待解决的问题。核对预览后自行复制粘贴。
- **按站控制。** 「高级与数据」可分别停用 ChatGPT 或 Gemini，调整目录和搜索快捷键。总开关优先。

[操作与升级说明](extension/docs/WORKSPACE.md) · [2.1.2 实测记录](extension/docs/RELEASE_2.1.2.md)

- **搜到回复里的第几处。** 保持只看提问，输入关键词仍可搜索回复。用 Enter 和 Shift+Enter 前后定位，或点击搜索框下方的箭头。收藏也可单独筛选。
- **带走需要的问答。** 在消息右侧点「…」复制本轮、仅复制回复或复制单条。点「多选」勾选问答，或输入 `2,7-9` 添加轮次。预览时可切换「仅回复」，然后复制 Markdown 或导出 Markdown、PDF。
- **找到代码与表格。** 「内容」按代码、表格、来源、公式和图片分类。可按语言或内容检索，预览片段并跳回原文。表格支持复制为 TSV。
- **以后接着读。** 在一条消息中选字，点「标注」选择颜色、写批注或复制摘录。默认只在本页保留。点击「读到这里」手动保存位置，在同一对话中点「继续阅读」恢复。
- 详见[阅读工具使用说明](extension/docs/READING_TOOLS.md)和[1.16.0 验证记录](extension/docs/RELEASE_1.16.0.md)。商店提供的版本可能与本地源码不同。

- **对话时间轴与目录**：按提问与回复定位原消息，悬停预览，搜索关键词及上下文高亮。
- **收藏与章节**：本地星标、收藏筛选和备份；展开回复的真实标题，直接定位小节。
- **密集节点精确选择**：在附近消息列表中逐组选择，支持键盘操作。
- **返回阅读处**：查阅旧消息后恢复主动跳转前的相对阅读位置，最近最多 20 次，仅存当前标签页内存。
- **Markdown 和 PDF 导出**：「导出对话」按顺序保存已加载的提问与回复。筛选栏的下载按钮单独保存当前列表。
- **八种界面语言**：简体中文、繁体中文、英语、日语、韩语、西班牙语、法语、德语，或跟随浏览器。自动保存并更新已打开的时间轴，聊天正文和章节原文不翻译。
- **阅读体验**：Soft Utility 风格、深浅主题、左右位置、快捷键、图片与附件预览位置保护。

支持 `chatgpt.com`、`chat.openai.com`、`gemini.google.com`。点击观察过的旧节点时，扩展尝试通过原生分页/滚动或 ChatGPT 虚拟列表恢复原消息，成功前校验实际 DOM，可随时取消。Gemini 仅用 DOM 和用户主动选择后的原页面滚动，不注入 ChatGPT MAIN 助手。

## 界面预览

以下截图来自 2.1.1 安装包，示例对话和收藏均为虚构数据。网页内容由测试页面提供。

![长对话中的消息目录](extension/docs/gallery/zh-light-directory.png)

<details>
<summary>查看收藏中心、设置页和工具栏弹窗</summary>

![按站点、标签和置顶筛选收藏](extension/docs/gallery/zh-light-library.png)

![深色设置页](extension/docs/gallery/zh-dark-settings.png)

![扩展弹窗](extension/docs/gallery/zh-light-popup.png)

</details>

在 `extension` 目录运行 `python tools/package_preview.py --output output/preview.html`，用浏览器打开生成的文件即可离线体验消息目录。设置与收藏中心展示的是实机截图。

## 安装源码版本

当前源码版本为 **2.1.2**，最低 Chromium 版本为 **120**。商店版本以对应浏览器实际提供的更新为准。

从 1.12.0 起，商店版在浏览器确认当前安装可以更新后，才会在消息目录和设置页显示提醒。两家商店分开判断。点击「查看更新方法」可查看安装来源、已安装版本、可用版本和操作步骤。「稍后提醒」仅对这次更新延后 24 小时。解压加载版不显示商店提醒。

1. 使用 **Code → Download ZIP** 并解压，或克隆本仓库。
2. 在 Edge 打开 `edge://extensions/`，或在 Chrome 打开 `chrome://extensions/`，开启开发者模式。
3. 选择「加载解压缩的扩展」或「加载已解压的扩展程序」，选择仓库的 **`extension` 文件夹**，其中直接包含 `manifest.json`。
4. 刷新 ChatGPT 与 Gemini 已打开的标签页，进入一段含多条消息的对话。

```sh
git clone https://github.com/644866730/conversation-timeline-helper.git
```

更新本地解压版时，先备份收藏和旧文件，保留原加载路径，更新原目录后在扩展管理页重新加载并刷新网页。不同扩展 ID 的数据不会自动继承，不要同时启用多个版本。详见 [安装与迁移说明](extension/INSTALL.txt)。

`Alt+Shift+T` 打开目录，`Alt+Shift+F` 搜索，`Alt+Shift+↑/↓` 切换消息；按 `Esc` 可取消定位。快捷键可能与系统或浏览器冲突，可在设置中关闭。

## 隐私与权限

内容脚本仅访问上述三个域名，唯一显式 API 权限是 `storage`。

对话标签页在内存中保存已读取的正文、搜索词和阅读锚点。PDF 预览页按用户选择在本地排版所选消息。持久存储保存设置、收藏匹配指纹、收藏时间和更新提醒状态。手动续读保留 90 天。选择保存标注后，本机还会保存选区定位信息、颜色和用户填写的批注。普通星标只保存指纹和时间。用户整理收藏时可添加标题、标签与置顶状态，还能单独选择保留会话地址和离线摘录。删除网站聊天不会清除本机记录。扩展不用 `chrome.storage.sync`。指纹不保证匿名。

扩展不向开发者发送聊天或使用数据，没有遥测、广告分析或远程可执行代码。打开或切换受支持的 ChatGPT 对话时，扩展使用浏览器现有的登录状态，在后台读取同一站点的当前对话网页。请求包含当前会话路径及用于定位的消息标识。扩展在当前标签页内核对会话和分支，按需读取更早的记录。关闭时间轴或切换对话会取消原请求。用户主动保存 Markdown 或 PDF 时，所选消息正文会写入本地文件；导出文件由用户保存、分享和删除。详见 [完整隐私说明](extension/PRIVACY.md)。

## 目录结构

```text
.
├── README.md / LICENSE / CONTRIBUTING.md / SECURITY.md
├── extension/              # 可直接加载的扩展工程
│   ├── manifest.json
│   ├── src/                # 索引、导航、主题与离线国际化
│   ├── popup/              # 设置、语言、收藏备份与诊断
│   ├── print/              # 本地 PDF 预览与打印
│   ├── icons/ / demo/      # 图标与本地模拟页面
│   ├── tests/ / tools/     # 回归测试、样式生成和打包
│   ├── docs/               # 当前能力、验证边界及历史记录
│   └── vendor/             # Markdown 解析、样式参考和第三方许可
└── index*.html / privacy*.html / support*.html / site.css / site.js
                            # GitHub Pages 中英文公开网站
```

## 开发与验证

安装和使用无需 Node.js、Python、后端或额外 API Key。完整开发测试使用 Node.js 18+ 和 Python 3.10+；浏览器场景另需 Playwright 与 Chromium。2.0 的本机跨标签测试另用 OpenSSL 创建仅供临时配置使用的本机测试证书。

```sh
cd extension
npm test
```

Node 检查无第三方 npm 依赖，无需 `npm install`。主题维护在 `src/theme.css`，时间轴规则在 `src/shell.css`、`src/extras.css` 和 `src/reading.css`。修改后运行 `npm run styles`，生成 `src/timeline.css` 与 `src/styles.js`；不要只改生成文件。保留 `vendor/reborn14/` 的来源和许可。

```sh
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/browser_test.py
python tests/loaded_browser_test.py
python tests/navigation_browser_test.py
python tests/preview_browser_test.py
python tests/gemini_browser_test.py
python tests/i18n_browser_test.py
python tests/user_text_browser_test.py
python tests/export_browser_test.py
python tests/reading_browser_test.py
python tests/interface_browser_test.py
```

2.1.1 的安装包测试见[版本验证记录](extension/docs/RELEASE_2.1.1.md)。以下为旧版实测结果。

1.12.1 的 208 项 Node 检查均通过。在已登录的 ChatGPT 和 Gemini 上共验证 98 次消息跳转，另检查了章节、搜索、收藏和导出。详见[双平台实测记录](extension/docs/LIVE_AUDIT.md)和[更新提醒说明](extension/docs/UPDATE_REMINDERS.md)。

v1.8.0 验证基线共 **300 项自动检查通过**：116 项 Node 检查、66 项基础浏览器场景、24 项已加载索引、25 项导航、27 项预览保护、24 项 Gemini 和 18 项国际化。浏览器结果来自真实 Chromium 渲染下的本地 DOM/Chrome API 模拟，不能视为原生 Edge 安装、跨浏览器重启持久化或所有真实账号灰度界面验收。以上是 v1.8.0 的验证基线，不代表 v1.8.1 已重新完成全部场景回归。基线说明见 [语言支持与验证记录](extension/docs/LANGUAGE_SUPPORT.md) 与 [兼容性边界](extension/docs/COMPATIBILITY.md)；历史版本报告保留在 `extension/docs/`，不代表当前版本的额外验收。

## 打包

在 `extension` 目录运行：

```sh
# 商店上传包：manifest.json 在 ZIP 根目录，仅运行与许可文件
python tools/package_store.py --output ../dist/Conversation-Timeline-v2.1.2-store-upload.zip

# 完整工程包：含源码、测试、演示与开发文档
python tools/package.py --include-site --output ../dist/Conversation-Timeline-v2.1.2-source.zip
```

不要把整个仓库 ZIP 或带顶层目录的源码包作为商店上传包。网站页面和内置隐私披露应保持一致；商店分发、审核与更新由对应平台处理。

## 已知限制与反馈

网页结构、虚拟列表和账号灰度界面会变化，可能影响识别或定位。如果 ChatGPT 只返回部分历史，目录会标示覆盖范围。已删除消息和其他分支不在当前索引中。预览关闭后的校正有时间限制，新手动动作会终止校正。

兼容性改进见 [更新记录](extension/CHANGELOG.md)。通过 [Issues](https://github.com/644866730/conversation-timeline-helper/issues) 反馈普通问题；请提供扩展/浏览器版本、操作步骤和预期/实际结果。分享诊断或截图前移除私人聊天、Cookie、密码和令牌。贡献见 [CONTRIBUTING.md](CONTRIBUTING.md)，安全问题见 [SECURITY.md](SECURITY.md)。

## 许可证与发布者

沿用 [MIT 许可](LICENSE) 并保留已有版权声明。部分样式与交互改编自 [Reborn14 / ChatGPT Conversation Timeline](https://github.com/Reborn14/chatgpt-conversation-timeline)，上游 MIT 许可在 [extension/vendor/reborn14/LICENSE](extension/vendor/reborn14/LICENSE)。详见 [第三方说明](extension/THIRD_PARTY_NOTICES.md)。

与 Microsoft、OpenAI、ChatGPT、Google、Gemini、Reborn14 均无官方隶属、赞助或认可关系。

公开发布者：**GuanChanghao** · 支持与隐私联系：**NikieRamamonjisoa@gmail.com**
