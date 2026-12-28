"""Build a self-contained offline UI tour using the real directory and local samples."""

import argparse
import base64
import json
from html import escape
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tests'))
from interface_fixture import conversation


def text(name):
    return (ROOT / name).read_text('utf-8-sig')


def image(name):
    return 'data:image/png;base64,' + base64.b64encode((ROOT / name).read_bytes()).decode('ascii')


def script(code):
    return '<script>' + re.sub('</script', lambda _: '<\\/script', code, flags=re.I) + '</script>\n'


def build():
    version = json.loads(text('manifest.json'))['version']
    sample = conversation('zh-CN', 'light')
    styles = text('demo/tour.css') + '\n' + text('src/highlights.css')
    icon = image('icons/icon128.png')
    theme = """<button type="button" class="round" data-appearance aria-label="深色外观">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path class="moon" d="M20.5 14.6A9 9 0 0 1 9.4 3.5a9.1 9.1 0 1 0 11.1 11.1Z"/>
      <path class="sun" d="M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
    </svg></button>"""
    head = f"""<meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'">
    <title>对话时间线 {version} · 离线体验</title>
    <link rel="icon" href="{icon}">"""
    bar = f"""<body>
    <div class="tour"><div class="tour-inner">
      <div class="tour-brand"><img src="{icon}" alt="">对话时间线 <small>v{version}</small></div>
      <nav class="tour-controls" aria-label="预览界面">
        <button type="button" id="toggle">打开目录</button>
        <button type="button" data-page="library" aria-haspopup="dialog">收藏中心</button>
        <button type="button" data-page="settings" aria-haspopup="dialog">扩展设置</button>
        {theme}
      </nav>
    </div></div>"""
    help_text = """<details class="tour-tip"><summary>关于演示</summary>
    <p>可搜索「日落」，试用星标、Shift 连选和 Markdown 导出。示例对话为虚构内容，关闭页面后数据清空。</p>
    <p>收藏中心和设置为实机截图。跨对话回跳、保存数据和 PDF 打印需安装扩展。</p></details>"""
    modal = f"""<dialog id="tour-viewer" aria-label="扩展页面实机截图">
      <div class="tour-caption">
        <strong>实机截图</strong>
        <div class="tour-select" role="group" aria-label="选择截图">
          <button type="button" data-page="library">收藏中心</button>
          <button type="button" data-page="settings">完整设置</button>
          <button type="button" data-page="popup">工具栏弹窗</button>
        </div>
        <form method="dialog" class="tour-actions">{theme}
          <button class="round" aria-label="关闭" autofocus>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </form>
      </div>
      <img id="static-shot" alt="">
    </dialog>"""
    page = (
        sample.split('</html>')[0]
        .replace('<title>湖畔周末</title>', head)
        .replace('<main>', '<style>' + styles + '</style>' + bar + '<main>')
        .replace('示例对话', '离线示例')
        .replace('</main>', help_text + '</main>' + modal)
    )
    gallery = {
        theme + '-' + kind: image(f'docs/gallery/zh-{theme}-{kind}.png')
        for theme in ('light', 'dark')
        for kind in ('popup', 'settings', 'library', 'library-mobile')
    }
    licenses = '\n\n'.join(text(name) for name in ('LICENSE','vendor/reborn14/LICENSE','vendor/marked/LICENSE.md'))
    page += '<template id="open-source-licenses">' + escape(licenses) + '</template>\n'
    page += script('window.tourGallery=' + json.dumps(gallery, separators=(',', ':')) + ';')
    scripts = re.findall(
        r'<script src="([^"]+)"></script>', text('demo/index.html').split('DEMO-SHIM-BEGIN')[1]
    )
    for name in scripts:
        source = (ROOT / 'demo' / name).resolve()
        assert ROOT in source.parents
        page += script(source.read_text('utf-8-sig'))
        if source.name == 'mock-extension.js':
            page += script("chrome.storage.local.set({'gtn:setting:language':'zh-CN'});")
    return page + script(text('demo/tour.js')) + '</body></html>\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    path = parser.parse_args().output
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_bytes(build().encode('utf-8'))
    print(path, path.stat().st_size)


if __name__ == '__main__':
    main()
