# Conversation Timeline 对话时间线 : GPT/Gemini · 1.12.1

**[从 Microsoft Edge 扩展商店安装](https://microsoftedge.microsoft.com/addons/detail/likbkmdilpnhppmjepjglegnobahphme)** · **[从 Chrome 网上应用店安装](https://chromewebstore.google.com/detail/plbppogkpcaodclgpghpboiijpbihbkc)**

适用于 ChatGPT 与 Gemini 网页版的非官方对话导航扩展。支持 `chatgpt.com`、`chat.openai.com` 和 `gemini.google.com`。时间轴固定高度，顶部是索引中的最早消息，底部是最新消息。较早节点会随消息数量增加逐渐压密。

打开或从侧栏切换 ChatGPT 对话时，时间轴自动在后台补齐当前分支的提问与回复。加载期间保留阅读位置。点击旧节点时，扩展通过网页原生滚动或分页定位原消息。遇到无法识别的网页版本时，时间轴随实际挂载的消息更新。

ChatGPT 近距离跳转使用短过渡，滚轮、触摸或阅读按键可立即接管。远距离跳转优先按当前虚拟列表的坐标直达目标。启用系统的减少动态效果后，近距离跳转也会直接到达。

## 1.12.1 新对话、重复提问与代码块

修复 Gemini 发送提问时的重复收录，以及 ChatGPT 新对话和侧栏切换后的分支识别与定位。ChatGPT 重新计算列表高度时，跳转到首条消息或章节后会复核落点。两站均可在目录中搜索回复里的代码，导出时保留代码正文和语言。详见[双平台实测记录](docs/LIVE_AUDIT.md)。

## 1.12.0 商店更新提醒

从 1.12.0 起，商店版在浏览器确认当前安装可以更新后，才会在消息目录和设置页显示提醒。两家商店分开判断。点击「查看更新方法」可查看安装来源、已安装版本、可用版本和操作步骤。「稍后提醒」仅对这次更新延后 24 小时。解压加载版不显示商店提醒。详见[更新提醒说明](docs/UPDATE_REMINDERS.md)。

## 1.11.2 重复消息、收藏和搜索

多次发送同样的提问时，时间轴会分别保留每一条。网页补载历史、延迟分配消息编号或切换显示偏好时，已选消息和收藏能继续对应原文。目录支持按 `#12` 查找第 12 条消息，也能搜索当前语言的图片标签。改进了 Gemini 图片对话的响应速度和小窗口下的目录布局。详见[功能复查记录](docs/FUNCTION_AUDIT.md)。

## 1.11.1 消息定位与高亮

修复 ChatGPT 首条提问遗漏、连续点击回弹和 Gemini 加载历史时的定位偏移。多条消息共用同一个滚动位置时，目录和时间轴会保留你选中的那一条。「返回阅读处」也会恢复该选择。详见[定位修复与验证记录](docs/POSITION_FIX.md)。

## 1.11.0 完整回复与 PDF 导出

目录底部可选 Markdown 或 PDF。点击「导出对话」保存已加载的双方消息，点击筛选栏的下载按钮保存当前结果。长回复、代码、表格、公式、图片和来源链接使用同一份正文，已移出页面的消息仍可导出。PDF 在本地预览页排版，点击「保存为 PDF」后在浏览器打印窗口选择「另存为 PDF」。

## 1.10.2 正文识别与问答导出

普通提问、引用下方的输入和附带文件的输入都使用用户自己的正文生成预览。目录底部的「导出对话」包含当前已加载的提问与 AI 回复，即使目录设为只看提问。要单独导出当前搜索或收藏结果，可点击筛选栏的下载按钮。

## 1.10.1：引用与附件消息正文识别

ChatGPT 和 Gemini 的提问带有引用、文件或图片时，优先使用用户输入的文字生成目录、搜索与悬停预览。兼容空占位块、可点击的正文容器和多段输入，Markdown 导出使用相同的正文范围。没有用户文字时继续显示非文本提示。更新扩展后刷新对话页面生效。

本次验证包含 32 项本地 DOM 专项、两平台的目录／搜索／预览／导出检查及 135 项核心回归。复现方法与验证边界见 [正文识别修复说明](docs/USER_TEXT_FIX.md)。

## 刷新后查看最新消息

刷新现有对话后，扩展等待消息分批加载，并定位到最新一轮。ChatGPT 显示思考或生成状态时，扩展会将该状态带入视野，并在回复出现后跟进。手动浏览、点击节点或切换对话会结束自动定位。即使时间线只显示自己的提问，也会定位到最新助手回复。

## 1.8.3 滚动回跳修复

节点即时定位一次，后续仅核对可见范围。鼠标、触摸、滚动条和阅读按键都能让旧定位退出。普通弹窗关闭时不会改变阅读位置。

## 1.8.2：提问优先与手动阅读

默认只显示自己的提问；可在目录的范围选择或设置中切换到“提问与回复”。已有用户明确保存的选择继续保留。成功定位的提示显示在对应时间轴节点左侧（左停靠时自动避让屏幕边缘）。手动滚轮、触摸、阅读按键或拖动滚动条时停止尚未完成的扩展定位与校正；快速选择另一个节点时，旧请求不再继续控制页面。更新扩展并刷新对话网页后生效。

## 1.8.1：目录入口位置

目录入口与时间轴轨道整体下移 64px，避开网页顶部原生操作。目录入口与轨道之间保留间距，轨道底部仍距视口 40px。

## 1.8.0：界面语言切换

在扩展弹窗或独立设置页的「常用设置 → 界面语言」选择简体中文、繁体中文、English、日本語、한국어、Español、Français 或 Deutsch，也可跟随浏览器。语言保存在本地，已打开的 ChatGPT 与 Gemini 时间轴会即时更新，无需因切换语言刷新网页。

设置、消息目录、按钮、无障碍标签、状态提示及 Markdown 导出的说明文字一起切换。聊天正文、搜索词和回复章节原文保持原样，搜索、收藏、章节展开及阅读状态不因语言切换清空。翻译随扩展离线提供，不调用翻译服务、不增加权限。首次更新扩展后仍需刷新网站，加载新脚本。验证范围见 [语言支持说明](docs/LANGUAGE_SUPPORT.md)。

## 1.7.0：Gemini 时间轴

- 为 `gemini.google.com` 接入时间轴、消息目录、搜索、悬停预览、本地收藏、章节导航、密集节点选择、阅读返回和 Markdown 导出，继续只索引当前页面实际加载过的内容。
- Gemini 会话地址识别支持普通 `/app/<会话ID>`、Gem `/gem/<GemID>/<会话ID>` 与 `/share/<分享ID>`，兼容相应 `/u/<账号序号>/` 前缀。`/app` 等没有稳定会话 ID 的页面使用临时收藏。
- Gemini 与 ChatGPT 的收藏作用域隔离，ChatGPT 原有收藏键保持兼容；导入导出仍使用 v1 收藏备份格式。
- Gemini 适配读取页面 DOM，旧消息仅在主动选择后尝试通过原页面滚动恢复。React MAIN 定位助手仍仅在 ChatGPT 注入，不在 Gemini 运行。
- 设置连接状态显示当前平台，自动主题跟随当前网站。API 权限仍只有 `storage`，内容脚本站点访问范围新增 `gemini.google.com`。
- 已在登录后的真实 Gemini 页面临时加载并检查识别、搜索、章节跳转和阅读返回；全部 270 项本地测试通过。原生扩展安装持久化和所有灰度界面仍需使用验收，详情见 [Gemini 支持与验证边界](docs/GEMINI_SUPPORT.md)。

## 1.6.0：长对话实用工具

- **回复章节目录**：在回复下点击「查看章节」，按页面实际 h1–h6 标题定位；标题变更时提示并退回所在回复。每条回复最多显示 64 个标题。
- **密集节点精确选择**：鼠标单击间距不足的圆点区域，先展开附近 10 条消息，逐组选择。键盘聚焦节点后 Enter 仍可直接定位。开始搜索时自动回到完整的当前显示范围。
- **Markdown 和 PDF 导出**。目录底部的「导出对话」按顺序保存已加载的问答，筛选栏的下载按钮只保存当前列表。文件保留可读取的标题、代码块和表格。
- 保持 Soft Utility 风格、storage 权限及 v1 收藏备份格式。正文只有用户主动导出时才写入下载文件。

## 1.5.0：Soft Utility 与阅读返回

- 按 [StyleKit 柔和工具风](https://www.stylekit.top/zh/styles/soft-utility) 统一时间轴、消息目录、悬浮预览、设置弹窗、独立设置页与隐私页。深青主色、雾绿底色、柔和状态色，支持深浅色与减少动态效果。
- 页面内新增可见的「目录」按钮；关闭目录后焦点返回入口。
- 搜索结果显示关键词附近的上下文并安全高亮，支持 ↑ / ↓ / Home / End 选择结果、Enter 定位。
- 新增「返回阅读处」，保存最近最多 20 次主动跳转前的消息与相对偏移。仅存当前标签页内存，切换会话、重建索引或关闭扩展后清空。
- 搜索筛选时复用时间轴节点，减少重建；Windows 生成的嵌入样式与独立 CSS 字节一致。
- 权限仍为 storage，收藏备份格式仍为 v1。

## 预览位置保护

原生图片或附件预览打开时，时间轴暂停交互并让出点击区域。关闭后保持预览前的阅读位置。必要校正最长约 1 秒，新手动动作会终止校正。主动选择时间轴节点可启动跨页导航。

## 安装与迁移

无需编译。解压并在 Edge 的 edge://extensions/ 或 Chrome 的 chrome://extensions/ 开启开发者模式，选择「加载已解压的扩展程序」，选中包含 manifest.json 的本目录，再刷新 ChatGPT 或 Gemini。更新已有版本后，两平台已打开的标签页都需要刷新；浏览器可能要求确认新增 Gemini 站点访问。

本发布源移除了固定开发 ID 的 key，加载后可能成为新扩展。旧版请先导出收藏，再停用旧版、加载新版、导入收藏。不能承诺自动继承不同扩展 ID 下的数据；不要同时启用两个版本。内存索引刷新后重建。

## 文件与构建

运行时使用 manifest.json、src/、popup/、print/、vendor/、icons/、privacy.html、privacy.css、PRIVACY.md 与许可文件。建议使用打包脚本生成安装目录所需的完整文件。

商店专用打包：`python tools/package_store.py --output store-upload.zip`。此 ZIP 的 manifest.json 在根目录，并按白名单排除测试和演示文件。安装不需要 Python；只有重新打包才需 Python 3.9+。共享配色维护在 `src/theme.css`，修改后运行 `npm run styles` 更新注入样式。

完整源码打包：`python tools/package.py`，不要将其替代商店上传包。

开发测试：`npm test`、`python tests/browser_test.py`、`python tests/loaded_browser_test.py`、`python tests/navigation_browser_test.py`、`python tests/preview_browser_test.py`、`python tests/gemini_browser_test.py`、`python tests/i18n_browser_test.py`。浏览器测试需 tests/requirements.txt 中的开发依赖以及可用 Chromium。

## 隐私与许可

已读取的正文保留在对话标签页内存中。选择 PDF 后，扩展将所选内容交给本地预览页排版。本地存储保存设置、收藏指纹、收藏时间和更新提醒状态。会话路径和必要交互仅用于本地导航。详见 PRIVACY.md。

部分样式源自 Reborn14 的 MIT 项目；保留 LICENSE、THIRD_PARTY_NOTICES.md 与 vendor/reborn14/LICENSE。本项目不是 OpenAI、Google 或 Reborn14 官方版本。

## 验证边界

平台机制与已知限制见 docs/COMPATIBILITY.md，当前版本的验收范围以实际测试记录为准。docs/TEST_REPORT.md、docs/SOFT_UTILITY.md 与 docs/READING_TOOLS.md 分别保留历史版本记录。此前的本地模拟测试，以及查看已登录 Gemini 页面结构，都不能视为两平台全部真实场景已完成验收；网站结构和灰度差异可能影响识别及换页定位。

## 发布者与联系

公开发布者：GuanChanghao。支持与隐私联系：NikieRamamonjisoa@gmail.com。

[产品网站](https://644866730.github.io/conversation-timeline-helper/) · [隐私政策](https://644866730.github.io/conversation-timeline-helper/privacy.html) · [使用与支持](https://644866730.github.io/conversation-timeline-helper/support.html)。源码公开不代表已通过 Edge Add-ons 或 Chrome 网上应用店审核。
