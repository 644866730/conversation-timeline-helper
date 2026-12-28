"""Offline end-to-end checks for the installed MV3 extension on both sites.
Run with a full Chromium build. Only synthetic conversations are served.
The temporary test profile gets clipboard read access to verify user copies.
The installed extension itself still has only the storage permission.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import tempfile
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HOST = '#gpt-timeline-next-root'
SITES = {'chatgpt':'https://chatgpt.com/share/reader-demo', 'gemini':'https://gemini.google.com/app/reader-demo'}
PASSAGE = '只保存偏移量，不保存这段原始正文'
KEYWORD = 'sync_styles.py'
NOTE = '复查图表，周五讨论'
CODE = 'from pathlib import Path\n    print(Path.cwd())'
LANGUAGES = ['zh-CN','zh-TW','en','ja','ko','es','fr','de']


def fixture(platform):
    rounds = []
    for n in range(1,10):
        prompt = f'<p class="query-text-line">第 {n} 个任务 · question-{n}</p>'
        answer = f'<p>已完成第 {n} 步 · result-{n}</p>'
        if n == 1:
            answer += f"""<h2>安装与发布</h2>
              <p id="quote">{PASSAGE}</p><p id="hit1">检查 <b>sync_</b>styles.py 的路径。</p>
              <p class="spacer">编译扩展前，请先确认样式和文档一致。</p>
              <p id="hit2">现在执行 sync_styles.py。</p>
              <p class="spacer">检查生成文件，然后开始测试。</p>
              <p id="hit3">最后一次核对 sync_styles.py。</p>
              <pre id="python"><code class="language-python">{CODE}</code></pre>
              <div data-chatgpt-copy-code="echo final">
                <div data-code-block="true" data-language="sh"><div class="cm-content" contenteditable="true">EDITOR_DRAFT</div></div>
              </div>
              <table id="table"><thead><tr><th>方法</th><th>分数</th></tr></thead>
              <tbody><tr><td>基线</td><td>42</td></tr><tr><td colspan="2">=SAMPLE()</td></tr></tbody></table>
              <p><a id="source" href="https://research.example.test/report?ref=2#p1">研究报告</a></p>
              <p>公式 <span data-math="x^2 + y">rendered maths</span></p>
              <img alt="示例图" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2PYtGnTfwAHQgLclF/7VwAAAABJRU5ErkJggg==">
              <div role="toolbar">NOT_A_NOTE</div><div hidden>HIDDEN_CONTENT</div>"""
        answer = f'<div class="markdown" data-assistant-markdown-root id="answer-{n}">{answer}</div>'
        if platform == 'gemini':
            markup = f'<div class="conversation-container" id="r{n}"><user-query>{prompt}</user-query><model-response>{answer}</model-response></div>'
        else:
            markup = f'<article data-turn="user" data-message-id="u{n}">{prompt}</article><article data-turn="assistant" data-message-id="a{n}">{answer}</article>'
        rounds.append(markup)
    holder = 'chat-window' if platform == 'gemini' else 'div'
    css = """
    html,body{margin:0;color:#233c40;background:#fff;font:17px/1.65 system-ui,sans-serif}
    main,chat-window,model-response,user-query{display:block}
    main{max-width:680px;margin:0 450px 0 75px;padding:62px 0 350px}
    article[data-turn=user],user-query{font-weight:bold;background:#e6f4f0;border-radius:20px;padding:4px 18px}
    article[data-turn=assistant],model-response{padding:10px 18px 90px}
    p.spacer{height:345px;color:#577276}
    pre{padding:20px;background:#eef3f6;border-radius:10px}
    table{border-collapse:collapse}td,th{padding:8px 18px;border:1px solid #ced8d6}
    @media(max-width:900px){main{margin:0 25px}}
    """
    return ('<!doctype html><meta charset="utf-8"><style>'+css+'</style><main><'+holder+'>'+
            ''.join(rounds)+'</'+holder+'><form><textarea id="draft">DRAFT</textarea></form></main>')


def run(context, platform, worker, out):
    page = context.new_page()
    page.set_default_timeout(5500)
    page.set_viewport_size({'width':1366,'height':850})
    errors, requests, checks = [], [], []
    page.on('pageerror',lambda error: errors.append(str(error)))
    url = SITES[platform]
    origin = urlsplit(url).scheme+'://'+urlsplit(url).netloc
    context.grant_permissions(['clipboard-read','clipboard-write'],origin=origin)
    def intercept(route):
        if route.request.url in [url,url+'-second',url+'?temporary-chat=true']:
            route.fulfill(content_type='text/html; charset=utf-8',body=fixture(platform))
        else:
            requests.append(route.request.url)
            route.abort()
    page.route('**/*',intercept)
    host = page.locator(HOST)
    rows, markers = host.locator('.message-row'), host.locator('.marker')
    field = host.locator('.search-input')
    scope = host.locator('.scope-select')
    action = lambda name: host.locator('[data-action="'+name+'"]')
    def ok(name):
        print('PASS',platform,name,flush=True)
        checks.append(name)
    def snap(name,full=False):
        if out:
            target = page if full else host.locator('.panel')
            target.screenshot(path=out/(platform+'-'+name+'.png'),animations='disabled')
    def data():
        return worker.evaluate('chrome.storage.local.get(null)')
    def select_passage(selector='#quote'):
        page.locator(selector).evaluate("""node=>{
          node.scrollIntoView({block:'center'});
          const s=getSelection(),r=document.createRange(); r.selectNodeContents(node);
          s.removeAllRanges(); s.addRange(r);
        }""")
    def clipboard():
        # Windows clipboard APIs may round-trip LF through CRLF.
        return page.evaluate('navigator.clipboard.readText()').replace('\r\n','\n')
    def open_index():
        expect(markers).to_have_count(9)
        host.locator('.directory-launcher').click()
        expect(rows).to_have_count(9)
    def jump_to(cmd,expected):
        cmd()
        expect(host.locator('.hit-count')).to_have_text(str(expected)+' / 3')
        expect(host.locator('.search-wrap .hit-count')).to_have_attribute('aria-live','polite')
        expect(host.locator('.is-hit .row-count')).to_have_text('3 处')
        page.wait_for_function("""n=>{
          const top=document.querySelector('#hit'+n).getBoundingClientRect().top;
          return top>=0 && top<180;
        }""",arg=expected)
        return page.evaluate('scrollY')
    try:
        page.goto(url)
        open_index()
        expect(host).to_have_attribute('data-version','2.1.2')
        expect(scope).to_have_value('user')
        ok('browser loads release with prompt-only rail')
        snap('directory')
        field.fill(KEYWORD)
        expect(rows).to_have_count(1)
        expect(scope).to_have_value('all')
        expect(rows.first.locator('.row-count')).to_have_text('3 处')
        expect(rows.first.locator('.row-question')).to_contain_text('question-1')
        expect(markers).to_have_count(9)
        scope.select_option('user')
        expect(rows).to_have_count(0)
        expect(action('show-hidden')).to_contain_text('1')
        action('show-hidden').click()
        expect(rows).to_have_count(1)
        assert not data().get('gtn:setting:includeAssistant')
        ok('reply search, question context, hidden count and independent rail')
        before = page.locator('#answer-1').inner_html()
        field.focus()
        field.evaluate("e=>e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}))")
        expect(host.locator('.hit-count')).to_have_text('– / 3')
        first = jump_to(lambda:field.press('Enter'),1)
        second = jump_to(lambda:field.press('Enter'),2)
        third = jump_to(lambda:action('next-hit').click(),3)
        assert third > second+250 > first+500,(first,second,third)
        snap('search',True)
        jump_to(lambda:field.press('Shift+Enter'),2)
        jump_to(lambda:action('prev-hit').click(),1)
        jump_to(lambda:field.press('Shift+Enter'),3)
        assert page.locator('#answer-1').inner_html() == before
        ok('three exact in-message matches, split inline text, IME guard, wrap and reverse')
        action('return-reading').click()
        expect(action('forward-reading')).to_be_visible()
        expect(action('forward-reading')).to_be_focused()
        expect(host.locator('.toast')).to_contain_text('已返回')
        assert abs(page.evaluate('scrollY')-first) <= 5
        action('forward-reading').click()
        page.wait_for_function('y=>Math.abs(scrollY-y)<6',arg=third)
        expect(action('forward-reading')).to_be_hidden()
        expect(action('return-reading')).to_be_focused()
        ok('reading history restores offsets in both directions')
        action('star').click()
        expect(action('star')).to_have_attribute('aria-pressed','true')
        action('clear-search').click()
        expect(rows).to_have_count(9)
        action('filter-stars').click()
        expect(rows).to_have_count(1)
        expect(rows.first).to_have_attribute('data-role','assistant')
        scope.select_option('rail')
        expect(rows).to_have_count(0)
        action('show-hidden').click()
        expect(rows).to_have_count(1)
        action('filter-stars').click()
        expect(scope).to_have_value('user')
        ok('starred replies are visible with a prompts-only default')
        field.fill('#2')
        expect(rows).to_have_count(1)
        expect(host.locator('.row-count')).to_have_count(0)
        action('clear-search').click()
        rows.nth(1).locator('[data-action=row-more]').click()
        action('copy-round').click()
        text = clipboard()
        assert 'question-2' in text and 'result-2' in text and 'question-3' not in text,text
        action('copy-reply').click()
        text = clipboard()
        assert 'result-2' in text and 'question-2' not in text,text
        action('close-sheet').click()
        ok('number-only filter and one-click Markdown copies without unrelated messages')
        action('view-assets').click()
        expect(action('asset-go')).to_have_count(2)
        expect(action('asset-go').first).to_contain_text('python')
        host.locator('.asset-search').fill('sh')
        expect(action('asset-go')).to_have_count(1)
        action('asset-copy').first.click()
        assert clipboard() == 'echo final'
        host.locator('.asset-search').fill('python')
        action('asset-preview').first.click()
        expect(host.locator('.preview-entry pre')).to_have_text(CODE)
        action('preview-asset-copy').click()
        assert clipboard() == CODE,repr(clipboard())
        action('close-sheet').click()
        action('asset-copy').first.click()
        assert clipboard() == CODE,repr(clipboard())
        action('asset-go').first.click()
        expect(host.locator('.toast')).to_contain_text('代码 1')
        assert 0 < page.locator('#python').bounding_box()['y'] < 180
        ok('language, code indentation, virtual editor payload and block navigation')
        action('assets-table').click()
        expect(action('asset-go')).to_contain_text('合并单元格')
        action('asset-copy').click()
        assert clipboard().startswith("方法\t分数\n基线\t42\n'=SAMPLE()"),clipboard()
        action('asset-go').click()
        expect(host.locator('.toast')).to_contain_text('表格 1')
        action('assets-link').click()
        expect(action('asset-go')).to_have_count(1)
        expect(action('asset-go')).to_contain_text('research.example.test')
        action('asset-copy').click()
        assert clipboard() == 'https://research.example.test/report?ref=2#p1'
        action('asset-go').click()
        expect(host.locator('.toast')).to_contain_text('来源 1')
        action('assets-math').click()
        expect(action('asset-go')).to_contain_text('x^2 + y')
        action('assets-image').click()
        expect(action('asset-go')).to_contain_text('示例图')
        action('assets-code').click()
        snap('assets')
        ok('TSV safety, span warning, exact source URL, formulas and images')
        action('pick-mode').click()
        field.fill('result-7')
        action('pick-round').check()
        field.fill('question-2')
        action('pick-round').check()
        expect(host.locator('.outside-picks')).to_contain_text('1 轮')
        host.locator('.range-field').fill('2,15')
        action('add-range').click()
        expect(host.locator('.toast')).to_contain_text('有效轮次')
        expect(action('preview-picked')).to_contain_text('2 轮')
        host.locator('.range-field').fill('7，9-9')
        action('add-range').click()
        action('preview-picked').click()
        preview = host.locator('.preview-entry strong')
        expect(preview).to_have_text(['提问 2','回复 2','提问 7','回复 7','提问 9','回复 9'])
        snap('selection')
        action('preview-replies').check()
        expect(preview).to_have_text(['回复 2','回复 7','回复 9'])
        action('copy-selection').click()
        copied = clipboard()
        assert 'question-' not in copied and copied.index('result-2')<copied.index('result-7')<copied.index('result-9')
        with page.expect_download() as downloading:
            action('save-markdown').click()
        md = Path(downloading.value.path()).read_text(encoding='utf-8')
        assert copied == md and 'result-6' not in md and url not in md
        with context.expect_page(timeout=8000) as opened:
            action('save-pdf').click()
        pdf = opened.value
        expect(pdf.locator('#print')).to_be_enabled()
        expect(pdf.locator('.role')).to_have_text(['回复 2','回复 7','回复 9'])
        assert 'question-' not in pdf.locator('main').inner_text()
        payload = pdf.pdf(format='A4',print_background=True)
        assert payload.startswith(b'%PDF-') and len(payload)>2000
        pdf.close()
        page.bring_to_front()
        ok('cross-search multi-select, ranges, input validation, original order, clipboard, MD and PDF parity')
        page.evaluate("document.querySelector('#answer-7 p').textContent='regenerated alternative'")
        expect(host.locator('.reading-sheet')).to_contain_text('内容已变化')
        expect(action('save-markdown')).to_have_count(0)
        action('close-sheet').click()
        action('remove-changed').click()
        expect(action('preview-picked')).to_contain_text('2 轮')
        action('clear-picks').click()
        action('pick-mode').click()
        action('clear-search').click()
        expect(rows).to_have_count(9)
        ok('stale preview is invalidated on regeneration')
        select_passage('.cm-content')
        page.wait_for_timeout(225)
        expect(action('annotate')).to_be_hidden()
        page.evaluate("""() => {const a=document.querySelector('#quote'),b=document.querySelector('#answer-2 p');
          const r=document.createRange(),s=getSelection();r.setStart(a.firstChild,0);r.setEnd(b.firstChild,3);s.removeAllRanges();s.addRange(r)}""")
        page.wait_for_timeout(225)
        expect(action('annotate')).to_be_hidden()
        select_passage()
        action('annotate').click()
        expect(action('keep-local')).not_to_be_checked()
        host.locator('.reading-note').fill('not-in-storage')
        action('save-note').click()
        expect(host.locator('.annotation-card')).to_contain_text('仅本页')
        assert not any(key.startswith('gtn:mark:') for key in data())
        ok('draft and cross-message selections are ignored, notes are temporary by default')
        action('edit-note').click()
        action('color-green').click()
        host.locator('.reading-note').fill(NOTE)
        action('keep-local').check()
        snap('annotation')
        action('save-note').click()
        expect(host.locator('.annotation-card')).to_contain_text(NOTE)
        expect(host.locator('.annotation-card')).to_contain_text('本机')
        action('copy-excerpt').click()
        assert clipboard() == PASSAGE
        action('copy-with-question').click()
        assert 'question-1' in clipboard() and PASSAGE in clipboard()
        snap('notes')
        action('view-messages').click()
        expect(host.locator('.annotation-card')).to_have_count(0)
        assert not host.evaluate("(n,word)=>n.shadowRoot.textContent.includes(word)",NOTE)
        action('view-notes').click()
        expect(host.locator('.annotation-card')).to_contain_text(NOTE)
        action('close').click()
        expect(host.locator('.annotation-card')).to_have_count(0)
        host.locator('.directory-launcher').click()
        expect(host.locator('.annotation-card')).to_contain_text(NOTE)
        ok('note views release hidden DOM text on tab switch and panel close')
        saved = data()
        records = [v for k,v in saved.items() if k.startswith('gtn:mark:')]
        assert len(records)==1 and records[0]['note']==NOTE and records[0]['color']=='green',records
        assert set(records[0]) == {'v','time','color','start','end','item','text','note'}
        ok('manual note, color, edit and excerpt copies')
        page.locator('#hit2').evaluate("n=>n.scrollIntoView({block:'start'})")
        page.wait_for_timeout(200)
        saved_y = page.evaluate('scrollY')
        action('note-progress').click()
        expect(action('note-resume')).to_be_visible()
        saved = data()
        assert sum(k.startswith('gtn:progress:') for k in saved)==1
        raw = json.dumps(saved,ensure_ascii=False)
        for token in [KEYWORD,url,'not-in-storage',PASSAGE,'EDITOR_DRAFT','question-','result-','reader-demo','NOT_A_NOTE']:
            assert token not in raw,token
        ok('local reading record and explicit storage field allowlist')
        worker.evaluate("chrome.storage.local.set({'gtn:reader:progress':false,'gtn:reader:selection':false})")
        expect(action('note-resume')).to_have_count(0)
        expect(host.locator('.reading-page')).to_contain_text('划词标注已关闭')
        worker.evaluate("chrome.storage.local.set({'gtn:reader:progress':true,'gtn:reader:selection':true})")
        expect(action('note-resume')).to_be_visible()
        ok('live setting changes update the open notes tab without deleting records')
        page.reload()
        open_index()
        expect(action('resume-reading')).to_be_visible()
        action('resume-reading').click()
        expect(host.locator('.toast')).to_contain_text('已继续')
        assert abs(page.evaluate('scrollY')-saved_y)<8
        ok('a normal refresh retains the manual bookmark for explicit resume')
        page.goto(url+'-second')
        open_index()
        action('view-notes').click()
        expect(host.locator('.annotation-card')).to_have_count(0)
        expect(action('note-resume')).to_have_count(0)
        page.goto(url)
        open_index()
        action('view-notes').click()
        expect(host.locator('.annotation-card')).to_contain_text(PASSAGE)
        expect(action('note-resume')).to_be_visible()
        action('note-resume').click()
        expect(host.locator('.toast')).to_contain_text('已继续')
        assert abs(page.evaluate('scrollY')-saved_y)<8,(saved_y,page.evaluate('scrollY'))
        action('note-go').click()
        expect(host.locator('.toast')).to_contain_text('可用')
        assert 0<page.locator('#quote').bounding_box()['y']<180
        ok('conversation isolation, persisted highlight and manual resume after reopening')
        page.evaluate("document.querySelector('#quote').textContent='new content'")
        expect(host.locator('.annotation-card')).to_contain_text('原文尚未加载或已变化')
        expect(action('copy-excerpt')).to_have_count(0)
        action('edit-note').click()
        action('delete-note').click()
        action('delete-note').click()
        expect(host.locator('.annotation-card')).to_have_count(0)
        action('delete-progress').click()
        expect(action('note-resume')).to_have_count(0)
        assert not any(k.startswith(('gtn:mark:','gtn:progress:')) for k in data())
        ok('changed passage never silently retargets, deletion removes local records')
        if platform=='chatgpt':
            page.goto(url+'?temporary-chat=true')
            open_index()
            select_passage()
            action('annotate').click()
            expect(action('keep-local')).to_be_disabled()
            action('save-note').click()
            action('note-progress').click()
            expect(action('note-resume')).to_be_visible()
            assert not any(k.startswith(('gtn:progress:','gtn:mark:')) for k in data())
            page.reload()
            open_index()
            action('view-notes').click()
            expect(host.locator('.annotation-card')).to_have_count(0)
            expect(action('note-resume')).to_have_count(0)
            ok('temporary chat never persists annotations or reading progress')
        page.goto(url)
        open_index()
        field.fill(KEYWORD)
        action('pick-mode').click()
        action('pick-round').check()
        page.set_viewport_size({'width':350,'height':640})
        for lang in LANGUAGES:
            worker.evaluate("lang=>chrome.storage.local.set({'gtn:setting:language':lang,'gtn:setting:theme':'dark'})",lang)
            expect(host).to_have_attribute('lang',lang)
            expect(host).to_have_attribute('data-theme','dark')
            for selector in ['.panel','.reading-tabs','.reading-extra','.reading-actions','.filter-row']:
                assert host.locator(selector).evaluate('n=>n.scrollWidth<=n.clientWidth+1'),(lang,selector)
        snap('narrow-dark')
        worker.evaluate("chrome.storage.local.set({'gtn:setting:language':'zh-CN','gtn:setting:theme':'auto'})")
        expect(host).to_have_attribute('lang','zh-CN')
        ok('all eight languages fit the narrow dark search and pick controls')
        assert not errors,errors
        assert not [r for r in requests if not r.endswith('favicon.ico')],requests
        ok('no external source requests or uncaught page errors')
        return checks
    except Exception:
        if out: page.screenshot(path=out/(platform+'-failure.png'))
        raise
    finally:
        page.close()


def settings_check(context,worker):
    data = worker.evaluate('chrome.storage.local.get(null)')
    stars = {k:v for k,v in data.items() if k.startswith('gtn:star:')}
    assert len(stars)==2
    worker.evaluate("""chrome.storage.local.set({
        'gtn:mark:0123456789abcdef:abcdef0123456789':{v:1,note:'deliberate test note'},
        'gtn:progress:0123456789abcdef':{v:1,offset:-10,time:Date.now()}
    })""")
    page = context.new_page()
    page.goto(worker.url.split('/src/')[0]+'/popup/options.html')
    page.locator('#tab-advanced').click()
    page.locator('#reading-details summary').click()
    expect(page.locator('#reading-count')).to_have_text('2 条')
    page.locator('#selection').uncheck()
    page.locator('#progress').uncheck()
    page.reload()
    page.locator('#tab-advanced').click()
    page.locator('#reading-details summary').click()
    expect(page.locator('#selection')).not_to_be_checked()
    expect(page.locator('#progress')).not_to_be_checked()
    page.on('dialog',lambda dialog:dialog.accept())
    page.locator('#clear-notes').click()
    expect(page.locator('#reading-count')).to_have_text('1 条')
    page.locator('#clear-progress').click()
    expect(page.locator('#reading-count')).to_have_text('0 条')
    data = worker.evaluate('chrome.storage.local.get(null)')
    assert {k:v for k,v in data.items() if k.startswith('gtn:star:')}==stars
    assert not any(k.startswith(('gtn:mark:','gtn:progress:')) for k in data)
    page.close()
    print('PASS settings toggles, separate bulk deletion and star isolation',flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium',type=Path)
    parser.add_argument('--extension',type=Path,default=ROOT)
    parser.add_argument('--out',type=Path)
    args = parser.parse_args()
    if args.out: args.out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
        ext = args.extension.resolve()
        ctx = pw.chromium.launch_persistent_context(Path(temp)/'profile',executable_path=args.chromium,
            headless=True,locale='zh-CN',reduced_motion='reduce',
            args=[f'--disable-extensions-except={ext}',f'--load-extension={ext}'])
        try:
            worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
            results = {platform:run(ctx,platform,worker,args.out) for platform in SITES}
            settings_check(ctx,worker)
            print('RESULT',sum(map(len,results.values()))+1,'passed',flush=True)
            if args.out: (args.out/'checks.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
        finally:
            ctx.close()


if __name__ == '__main__':
    main()
