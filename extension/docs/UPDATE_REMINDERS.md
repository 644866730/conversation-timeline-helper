# 商店更新提醒 · 1.12.0

## 用户会看到什么

从 1.12.0 起，商店版可以提醒用户安装后续版本。浏览器确认有可用更新时，收起的「目录」入口会出现一个小圆点。打开 ChatGPT 或 Gemini 消息目录、工具栏设置弹窗或独立设置页，就能看到以下提醒。

> 🔔 有新版本可用，建议更新以获得更好的使用体验。
>
> **查看更新方法**　**稍后提醒**

「查看更新方法」会展开安装来源、当前版本、可用版本和浏览器操作步骤。可以先保存工作，再关闭扩展设置和 PDF 预览，重启浏览器，最后刷新已打开的对话页。浏览器也可能已在空闲时自动更新，无需额外操作。

「稍后提醒」在本次安装的所有标签页中将同一目标版本延后 24 小时。期间如果浏览器确认另一个更高版本可用，可以立即提醒。到期时重新核对可用性。页面处在后台时，等用户回来再处理。延后提醒不会暂停浏览器自动更新。

1.11.2 和更早的版本不包含提醒代码，无法主动显示升级到 1.12.0 的通知。手动加载的解压版也不会显示商店更新提醒。

## 两家商店如何分别判断

| 安装来源 | 正式扩展 ID | 更新资格 |
| --- | --- | --- |
| [Chrome 网上应用店](https://chromewebstore.google.com/detail/plbppogkpcaodclgpghpboiijpbihbkc) | `plbppogkpcaodclgpghpboiijpbihbkc` | 当前浏览器为该安装提供的更新 |
| [Microsoft Edge 加载项](https://microsoftedge.microsoft.com/addons/detail/likbkmdilpnhppmjepjglegnobahphme) | `likbkmdilpnhppmjepjglegnobahphme` | 当前浏览器为该安装提供的更新 |

扩展用 `runtime.getManifest().version` 读取已安装版本。浏览器按当前扩展的更新渠道检查可用性。浏览器品牌只决定更新步骤中使用 `chrome://extensions/` 还是 `edge://extensions/`。例如在 Edge 安装 Chrome 商店版时，版本来源仍是 Chrome 商店，管理页则使用 Edge 地址。

两家商店的审核、分批发布和设备可用性可能不同。仓库版本、上传包、审核稿和另一家商店的版本都不会触发提醒。浏览器尚未检查到更新时，可能晚于商店网页的展示时间。扩展从不抓取商店页面，也不依赖维护者手工填写最新版本。

## 实现与隐私

- `src/background.js` 在服务工作线程启动时监听 `runtime.onUpdateAvailable`，与原来的 PDF 路由共存。打开目录、设置或到达用户选择的提醒时间时，如果没有有效的会话记录，可通过 `runtime.requestUpdateCheck()` 补充确认。并发请求共用一次查询，同一浏览器会话内的结果缓存 24 小时。新下载事件可立即替换缓存。没有定时轮询，页面滚动和消息扫描不会发起查询。
- `src/update-core.js` 根据 Chromium 版本规则按数字逐段比较，并检查安装来源、当前版本、目标版本、确认时间和提醒期限。只有更高的有效版本才可显示。无更新、检查受限、离线且未确认、未知来源和异常返回值均保持静默。
- `chrome.storage.session` 保存本次浏览器会话的确认结果。`chrome.storage.local` 中的可用版本记录用于通知已打开的界面，单凭磁盘旧记录无法恢复提醒。延后记录按扩展 ID、已安装版本和目标版本隔离。升级后清理上一安装版本的本地记录。
- `src/update-notice.js` 供目录和两个设置入口共用。八种界面语言、深浅色和键盘操作均受支持。保存提醒时间失败时，用户可以原地重试。
- 显式权限仍只有 `storage`，站点访问范围不变。更新逻辑不读取聊天内容或登录信息，也不向开发者请求版本配置。用户的收藏备份不包含提醒数据。

浏览器行为可参阅 [Chrome 扩展更新生命周期](https://developer.chrome.com/docs/extensions/develop/concepts/extensions-update-lifecycle)、[runtime 更新接口](https://developer.chrome.com/docs/extensions/reference/api/runtime#method-requestUpdateCheck)、[扩展版本号规则](https://developer.chrome.com/docs/extensions/reference/manifest/version)和 [Microsoft Edge 扩展支持的 API](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support)。

## 验证范围

在 `extension` 目录运行 `node --test tests/*.test.cjs`。本次 190 项通过，其中 21 项覆盖更新提醒。专项测试文件为 `tests/updates.test.cjs` 和 `tests/update-notice.test.cjs`。

| 验证环境 | 覆盖内容 |
| --- | --- |
| Node 模拟浏览器更新接口 | 两店先后上架的两种顺序、同版与回退、版本数字比较、限流、离线、跨会话旧记录、并发查询、原生事件与慢响应竞态、升级清理、存储失败、PDF 消息路由 |
| Node 可控时钟与多界面模拟 | 同一目标延后 24 小时、到期时标签页不可见、重新确认后无更新、更高版本、各界面同步、停用与销毁、键盘焦点和错误恢复 |
| Ego 本地浏览器渲染 | ChatGPT 和 Gemini 模拟对话、弹窗、独立设置页、按钮和键盘、明暗主题、八种语言、320 至 440 像素窄窗口、Edge 安装 Chrome 商店版的操作提示 |
| Ego 长对话 | Gemini 模拟 160 轮问答，先返回无更新，再模拟浏览器确认更新。目录保留 160 条提问，按编号搜索并跳转到匹配的消息 |

Ego 使用本地合成消息、模拟的正式扩展 ID、浏览器更新返回值和独立存储。以上验证没有修改用户的真实扩展、收藏或账号，也没有触发真实商店下载。真实分批发布、浏览器自动安装和重启后的最终行为，仍需在含本功能的商店版本收到下一次更新时验证。
