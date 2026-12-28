# 对话时间线 2.1.1 验收记录

2026 年 12 月 28 日 · Windows · Chrome for Testing 153.0.8010.12 · Microsoft Edge 159.0.4402.55

**733 项主回归全部通过。** 在 Edge 另行通过 171 项已加载扩展与界面检查。中英文静态页面通过 17 项检查，离线预览通过 7 项检查。不同浏览器、像素密度和旧版升级路径的复测单独记录。

[升级指南](WORKSPACE.md) · [阅读与导出](READING_TOOLS.md) · [深色弹窗](gallery/zh-dark-popup.png) · [消息搜索](gallery/detail-search.png) · [收藏高亮](gallery/detail-library-search.png)

## 界面和交互

| 位置 | 复查结果 |
| --- | --- |
| 常用设置 | 弹窗由 400 × 592 缩至 400 × 488。八种语言在已连接、未连接状态下均可看到五项设置。成功保存提示自行消失，手动重新识别有反馈。 |
| 消息目录 | 384 × 768 面板中，九条短提问能完整显示。单一角色仅显示一个序号，提示和无障碍描述可读出完整消息编号。混合列表区分提问与回复。 |
| 搜索 | 搜索框内有命中计数和前后切换。Enter 和 Shift+Enter 循环定位，↑ 选末项，↓ 选首项。清除空结果筛选后焦点回到输入框，时间轴范围保持原设置。 |
| 多选 | Shift 点击两轮间的复选框可正向连选、反向取消。仅处理当前可见的轮次。点「完成」后仍可预览，清空选择会重置范围和「仅回复」。 |
| 内容和标注 | 内容页优先打开有结果的分类。Esc 可清除内容搜索。标注列表去掉重复教程，保留定位失效、关闭状态与保存范围说明。 |
| 收藏中心 | 卡片不显示内部编号。搜索词按普通文本匹配并高亮，支持标点。按 / 聚焦，Esc 保留分类。编辑取消后焦点回到原卡片，删除确认默认聚焦取消。 |
| 窄屏 | 在 280、320 和 350 像素宽度核对目录。检查八语标题和选项卡断词、键盘焦点、导出入口、长标签和短窗口滚动。 |
| 导出 | 两站分别生成 17 页长 PDF。校验中文检索、5,400 段重复内容、链接及末段。核对 Markdown、筛选导出和逐轮预览。外链图片仍需用户主动加载。 |

![对话导航和示例对话](gallery/zh-light-directory.png)

## 主回归分组

| 测试组 | 通过 |
| --- | ---: |
| Node.js 单元测试 | 269 |
| 扩展安装、收藏、数据、对照和快捷键 | 66 |
| 阅读、标注、多选和续读 | 42 |
| Markdown 和 PDF | 4 |
| 分支、索引和刷新位置 | 28 |
| 界面、焦点和本地演示 | 31 |
| 页面模拟中的目录、Gemini、语言和索引 | 148 |
| 页面模拟中的定位、提示和媒体预览 | 82 |
| 页面模拟中的滚动与提问正文 | 63 |
| **总计** | **733** |

完整 Chromium 进程中的 171 项检查加载了从安装 ZIP 解压的扩展，并检查项目附带的演示与说明。其余为 269 项单元测试和 293 项使用模拟扩展接口的页面测试。弹窗在 400 × 488 的后台扩展页面里使用真实标签查询和消息接口，未操作系统工具栏。网站的两套语言页面在 320 至 1420 像素共 11 种宽度下验证。站点和离线预览均检查了深浅色、图片比例、键盘切换和意外外部请求。

## 旧版升级与边界

分别在 Chromium 与 Edge 的临时配置里加载旧版、写入测试记录、关闭浏览器，再在同一路径加载 2.1.1。共覆盖八种组合。

| 起始版本 | 回读项目 |
| --- | --- |
| 1.12.1 | 扩展 ID、设置、时间轴位置与星标 |
| 1.16.0 | 上述项目，以及手动标注和阅读位置 |
| 2.0.0、2.1.0 | 上述项目，以及标题、标签、置顶、回跳地址和离线摘录 |

升级结论限于同一路径、同一扩展 ID。更换安装目录可能得到新的 ID，收藏备份也不含标注和阅读位置。详见[原位更新说明](WORKSPACE.md)。

所有对话与收藏均为本地构造。未登录 ChatGPT 或 Gemini 账号，没有发送对话。网站灰度界面、商店分发、真实打印机、macOS 与实体移动设备未实测。窄屏结果来自桌面浏览器调整视口。

## 安装包与复测

运行包使用 Manifest V3，ZIP 根目录有 `manifest.json`。共 59 个文件，304,423 字节。与 2.1.0 的清单相比只改动版本号。显式 API 权限仍只有 `storage`，注入站点保持为 chatgpt.com、chat.openai.com 和 gemini.google.com。未提交商店。

SHA-256 为 `bfc5eaab9740c66f49d426be615e05cf88bf5269f9ddc0f55e99e8a7ffd17ba9`。

复测环境使用 Node.js 24.15.0、Python 3.11.17、Playwright 1.63.0、pypdf 6.21.4 和 OpenSSL。以下命令在完整源码包的 `extension` 目录执行，旧版路径按实际位置填写。

```powershell
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
python tools/verify_release.py --previous "../Conversation-Timeline-v2.1.0-Chrome-Upload"
python tools/package_preview.py --output output/preview.html
python tools/verify_preview.py output/preview.html
python tools/verify_site.py
```

[完整复测脚本](../tools/verify_release.py)会先在临时目录打包，再从 ZIP 加载扩展，输出分组日志、截图、PDF 和 summary.json。可用 `--chromium` 指定完整 Chromium 或 Edge，`--page-browser` 指定页面测试引擎，`--pdf-python` 指定安装了 pypdf 的解释器。
