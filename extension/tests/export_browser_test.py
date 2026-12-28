"""Verify the installed extension's Markdown and PDF files on offline ChatGPT/Gemini pages."""
import argparse
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITES = {"chatgpt": "https://chatgpt.com/share/export-test", "gemini": "https://gemini.google.com/app/export-test"}
REPEATED = "alpha beta gamma delta. " * 5400
PROMPT = "介绍一下这个数据集"
MARKERS = ["ANSWER-START", "第一段结论", "两组结果", "Baseline", "code_head()", "code_tail()",
           "公式", "图一", "数据来源", "附加说明", "LONG-START", "LONG-END", "ANSWER-END"]


def fixture(platform):
    question = '<div class="quoted-text">QUOTE-CONTEXT</div><div class="file-preview-container">FILE-CONTEXT</div><p class="query-text-line">' + PROMPT + '</p>'
    answer = """<p>ANSWER-START</p><div class="markdown prose" data-assistant-markdown-root>
      <h2>第一段结论</h2><table><caption>两组结果</caption><thead><tr><th>方法</th><th>得分</th></tr></thead>
      <tbody><tr><td>Baseline</td><td>42</td></tr></tbody></table>
      <pre><code class="language-python">code_head()</code><br><code>    code_tail()</code></pre>
      <p>公式 <span data-math="x_{i} + y">rendered maths</span></p></div>
      <figure><canvas width="96" height="32" aria-label="图示"></canvas><figcaption>图一</figcaption></figure>
      <figure><svg role="img" width="160" height="30" aria-label="矢量图"><rect width="160" height="30" fill="#edf1ef"/>
      <text x="8" y="21">样本分布</text></svg><figcaption>样本分布图</figcaption></figure>
      <img alt="原始图表" src="https://images.example.test/chart.png">
      <img alt="历史图像" src="https://images.example.test/unavailable.png">
      <button data-testid="citation" data-url="https://example.org/study">数据来源</button>
      <aside><blockquote>附加说明</blockquote></aside><model-thoughts>HIDDEN-THOUGHT</model-thoughts>
      <div role="toolbar"><button>COPY-CONTROL</button></div><div hidden>HIDDEN-BRANCH</div>
      <div class="markdown"><p>LONG-START</p><p>""" + REPEATED + "</p><p>LONG-END</p></div>"
    # Match the current sites. The editor's draft is never the reply's copy payload.
    if platform == "gemini":
        answer += """<code-block><div class="code-block-decoration">JavaScript</div>
          <pre><code class="code-container language-javascript">const ready = true;
console.log(ready);
</code></pre></code-block>"""
        markup = f'<chat-window><div class="conversation-container" id="r1"><user-query>{question}</user-query><model-response id="reply">{answer}</model-response></div></chat-window>'
    else:
        answer += """<div data-chatgpt-copy-code="const ready = true;&#10;console.log(ready);">
          <div data-code-block="true" data-markdown-copy="code-block" data-language="javascript">
            <div>JavaScript</div><div class="cm-content" contenteditable="true">UNSAVED_EDITOR_DRAFT</div>
          </div></div>"""
        markup = f'<article data-turn="user" data-message-id="u1">{question}</article><article data-turn="assistant" data-message-id="a1" id="reply">{answer}</article>'
    return ("""<!doctype html><meta charset="utf-8"><style>main,chat-window,model-response,user-query{display:block}
      main{width:720px;margin:auto}td,th{padding:6px}</style><main>""" + markup + """</main>
      <script>const g=document.querySelector('canvas').getContext('2d'); g.fillStyle='#33635a'; g.fillRect(0,0,96,32);</script>""")


def check_order(content, markers):
    pos = -1
    for marker in markers:
        pos = content.find(marker, pos + 1)
        assert pos >= 0, marker


def read_markdown(page, host, action):
    with page.expect_download() as downloading:
        host.locator('[data-action=' + action + ']').click()
    return Path(downloading.value.path()).read_text(encoding="utf-8")


def open_pdf(context, host, action):
    with context.expect_page() as opening:
        host.locator('[data-action=' + action + ']').click()
    preview = opening.value
    expect(preview.locator('#print')).to_be_enabled(timeout=20000)
    assert preview.url.startswith("chrome-extension://") and '/print/index.html#' in preview.url
    return preview


def run(context, platform, output, pdf_python):
    page = context.new_page()
    if platform == "gemini":
        page.set_viewport_size({"width":360,"height":790})
    theme = "dark" if platform == "gemini" else "light"
    worker = context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
    worker.evaluate("t=>chrome.storage.local.set({'gtn:setting:theme':t})",theme)
    url = SITES[platform]
    page.route(url, lambda route: route.fulfill(content_type="text/html; charset=utf-8", body=fixture(platform)))
    def serve_image(route):
        if route.request.url.endswith('/unavailable.png'):
            route.fulfill(status=404,body='')
        else:
            route.fulfill(content_type='image/png',body=(ROOT / 'icons/icon48.png').read_bytes())
    context.route('https://images.example.test/*',serve_image)
    page.goto(url)
    host = page.locator('#gpt-timeline-next-root')
    host.locator('.directory-launcher').click()
    host.locator('.scope-select').select_option('user')
    expect(host.locator('.scope-select')).to_have_value('user')
    expect(host.locator('.message-row')).to_have_count(1)
    bounds = host.locator('.export-actions').bounding_box()
    assert 0 <= bounds['x'] and bounds['x'] + bounds['width'] <= page.viewport_size['width'] + 1
    page.evaluate("document.getElementById('reply').append(Object.assign(document.createElement('p'),{textContent:'ANSWER-END'}))")
    md = read_markdown(page,host,'export-markdown')
    check_order(md,[PROMPT,'## 回复 1',*MARKERS])
    assert REPEATED.strip() in md and md.count('ANSWER-START') == 1
    assert md.count('```javascript\nconst ready = true;\nconsole.log(ready);\n```') == 1
    assert 'UNSAVED_EDITOR_DRAFT' not in md and '\nJavaScript\n' not in md
    assert '```python\ncode_head()\n    code_tail()\n```' in md and '| Baseline | 42 |' in md
    assert r'$x_{i} + y$' in md and '](<data:image/png;base64,' in md
    assert 'data:image/svg+xml,' in md and '![原始图表](<https://images.example.test/chart.png>)' in md
    assert '[数据来源](<https://example.org/study>)' in md
    assert all(value not in md for value in ('QUOTE-CONTEXT','FILE-CONTEXT','COPY-CONTROL','HIDDEN-BRANCH','HIDDEN-THOUGHT','索引已截断'))
    page.evaluate("document.getElementById('reply').remove()")
    assert read_markdown(page,host,'export-markdown') == md
    assert 'ANSWER-START' not in read_markdown(page,host,'export-list')
    host.locator('input[value=PDF]').check()
    preview = open_pdf(context,host,'export-markdown')
    expect(host).to_have_attribute('data-theme',theme)
    expect(preview.locator('html')).to_have_attribute('data-theme',theme)
    expected_color = 'rgb(28, 28, 30)' if theme == 'dark' else 'rgb(255, 255, 255)'
    expect(preview.locator('main')).to_have_css('background-color',expected_color)
    print("PASS", platform, "PDF screen follows the directory theme", theme, flush=True)
    expect(preview.locator('.role')).to_have_text(['提问 1','回复 1'])
    check_order(preview.locator('main').inner_text(),[PROMPT,*MARKERS])
    assert preview.locator('pre').first.text_content() == 'code_head()\n    code_tail()'
    assert preview.locator('pre').last.text_content() == 'const ready = true;\nconsole.log(ready);'
    assert preview.get_by_alt_text('图示').evaluate('(img)=>img.naturalWidth') == 96
    assert preview.get_by_alt_text('矢量图').evaluate('(img)=>img.naturalWidth') == 160
    expect(preview.locator('img[src^=http]')).to_have_count(0)
    preview.locator('#images').click()
    expect(preview.locator('#print')).to_be_enabled()
    assert preview.get_by_alt_text('原始图表').evaluate('(img)=>img.naturalWidth') == 48
    expect(preview.get_by_role('link',name='历史图像')).to_have_count(1)
    expect(preview.locator('#status')).to_contain_text('1 张原图')
    assert preview.get_by_role('link',name='数据来源').count() == 1
    assert preview.locator('header').is_visible()
    assert preview.locator('.body p').first.evaluate("e=>getComputedStyle(e).fontSize") == '15px'
    preview.emulate_media(media='print')
    assert preview.locator('header').is_hidden()
    assert preview.locator('main').evaluate("e=>getComputedStyle(e).backgroundColor") == 'rgb(255, 255, 255)'
    assert preview.locator('.body p').first.evaluate("e=>getComputedStyle(e).fontSize") == '10.5px'
    # Never overlap the native print dialog and CDP printToPDF. Edge can
    # keep the native print job alive after the click has returned.
    target = output / (platform + '.pdf')
    preview.pdf(path=target,format='A4',print_background=True)
    preview.emulate_media(media='screen')
    expect(preview.locator('header')).to_be_visible()
    # Attach after PDF generation so only the real button can satisfy this assertion.
    preview.evaluate("window.addEventListener('beforeprint',()=>document.body.dataset.printed='yes',{once:true})")
    preview.locator('#print').click()
    expect(preview.locator('body')).to_have_attribute('data-printed','yes')
    preview.close()
    # PDF extraction runs in a separate interpreter when this machine keeps PDF tools in another runtime.
    subprocess.run([pdf_python,'-c',PDF_CHECK,str(target),PROMPT,*MARKERS],check=True)
    filtered = open_pdf(context,host,'export-list')
    expect(filtered.locator('.role')).to_have_text(['提问 1'])
    expect(filtered.locator('.body')).to_have_text(PROMPT)
    filtered.close()
    host.locator('.scope-select').select_option('all')
    host.locator('.search-input').fill('ANSWER-END')
    expect(host.locator('.message-row')).to_have_count(1)
    by_tail = open_pdf(context,host,'export-list')
    expect(by_tail.locator('.role')).to_have_text(['回复 1'])
    check_order(by_tail.locator('.body').inner_text(),MARKERS)
    by_tail.close()
    page.close()
    context.unroute('https://images.example.test/*',serve_image)
    print("PASS", platform, "mounted and unmounted Markdown, full and filtered PDF", flush=True)


PDF_CHECK = """
import re,sys
from pypdf import PdfReader
pdf=PdfReader(sys.argv[1])
assert len(pdf.pages)>2
text=''.join(re.sub(r'\\s+','',p.extract_text()) for p in pdf.pages)
pos=0
for m in sys.argv[2:]:
    pos=text.index(re.sub(r'\\s+','',m),pos)
assert text.count('alphabetagammadelta.')==5400, text.count('alphabetagammadelta.')
assert 'x_{i}+y' in text
links=[a.get_object().get('/A',{}).get('/URI') for p in pdf.pages for a in p.get('/Annots',[])]
assert 'https://example.org/study' in links,links
print(len(pdf.pages),'pages, searchable Chinese, all 5,400 repeated blocks, source link and final paragraph')
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium',type=Path)
    parser.add_argument('--extension',type=Path,default=ROOT)
    parser.add_argument('--output-dir',type=Path)
    parser.add_argument('--pdf-python',default=sys.executable)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        output = args.output_dir or Path(temp)
        output.mkdir(parents=True,exist_ok=True)
        ctx = pw.chromium.launch_persistent_context(Path(temp) / 'profile',executable_path=args.chromium,
            headless=True,locale='zh-CN',args=[f'--disable-extensions-except={args.extension}',f'--load-extension={args.extension}'])
        try:
            for platform in SITES:
                run(ctx,platform,output,args.pdf_python)
        finally:
            ctx.close()


if __name__ == '__main__':
    main()
