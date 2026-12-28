"""2.1 flows with real extension pages and synthetic ChatGPT/Gemini web pages.

Use a full Chromium or Edge executable. Pass --previous for a real in-place
upgrade in a throwaway profile. No user's browser profile is ever selected.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import shutil
import tempfile
import ssl
import hashlib
import base64
import subprocess
import threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from reading_browser_test import HOST, SITES, LANGUAGES, fixture

ROOT = Path(__file__).resolve().parents[1]
PREFS = {'gtn:setting:language':'zh-CN'}
LONG = '保留这段内容，检查换行和标点。'
FIRST = 'def scale(x):\n    value = x * 2\n    return value'
SECOND = 'def scale(x):\n    value = x * 3\n    print(value)\n    return value'
SNIP = '请复核路径和版本。'
checks = []


def ok(name):
    checks.append(name)
    print('PASS', name, flush=True)


def webpage(site):
    content = fixture(site)
    for n,code in [(2,FIRST),(7,SECOND)]:
        token = f'已完成第 {n} 步 · result-{n}</p>'
        content = content.replace(token,token+f'<pre id="snippet{n}"><code class="language-python">{code}</code></pre>')
    return content


def fixture_origin(profile):
    """Cover native tabs.create() navigations before Playwright attaches.

    Use a short-lived self-signed certificate only in this throwaway context.
    No OS DNS, trust store, certificates, or normal profile are touched.
    """
    base = profile.parent
    cert, key = base/'local.pem', base/'local.key'
    if not cert.exists():
        config = base/'local.cnf'
        config.write_text('[req]\ndistinguished_name=local\nprompt=no\n[local]\nCN=localhost\n',encoding='ascii')
        subprocess.run(['openssl','req','-new','-newkey','rsa:2048','-x509','-nodes','-days','1',
            '-config',str(config),'-keyout',str(key),'-out',str(cert)],capture_output=True,check=True)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*_args): pass
        def do_GET(self):
            full = 'https://'+self.headers.get('Host','')+self.path.split('?')[0]
            site = next((name for name,url in SITES.items() if full in (url,url+'-second',url+'-moved')),None)
            if not site:
                self.send_error(404)
                return
            body = webpage(site).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Content-Length',str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    server = ThreadingHTTPServer(('127.0.0.1',0),Handler)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert,key)
    server.socket = tls.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    return server


def launch(pw,profile,ext,browser,*,scale=1):
    server = fixture_origin(profile)
    port = server.server_port
    public = subprocess.run(['openssl','pkey','-in',str(profile.parent/'local.key'),'-pubout','-outform','DER'],
                            capture_output=True,check=True).stdout
    local_pin = base64.b64encode(hashlib.sha256(public).digest()).decode('ascii')
    rules = f'MAP chatgpt.com 127.0.0.1:{port},MAP gemini.google.com 127.0.0.1:{port},EXCLUDE 127.0.0.1,MAP * ~NOTFOUND'
    ctx = pw.chromium.launch_persistent_context(profile,executable_path=browser,headless=True,locale='zh-CN',
        reduced_motion='reduce',device_scale_factor=scale,viewport={'width':1366,'height':840},
        args=[f'--disable-extensions-except={ext}',f'--load-extension={ext}','--disable-background-networking',
              '--no-proxy-server','--host-resolver-rules='+rules,'--ignore-certificate-errors-spki-list='+local_pin])
    ctx.on('close',lambda _: (server.shutdown(),server.server_close()))
    ctx.set_default_timeout(6200)
    errors, unexpected = [], []
    def route(request):
        url = request.request.url
        for site,root in SITES.items():
            if url.split('?')[0] in [root,root+'-second',root+'-moved']:
                request.fulfill(content_type='text/html; charset=utf-8',body=webpage(site))
                return
        unexpected.append(url)
        request.abort()
    ctx.route('https://**/*',route)
    ctx.route('http://**/*',route)
    ctx.on('weberror',lambda e: errors.append(str(e.error)))
    for site in SITES.values():
        u = urlsplit(site)
        ctx.grant_permissions(['clipboard-read','clipboard-write'],origin=u.scheme+'://'+u.netloc)
    worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=6500)
    return ctx,worker,errors,unexpected


def data(worker):
    return worker.evaluate('chrome.storage.local.get(null)')


def store(worker,values):
    worker.evaluate('v=>chrome.storage.local.set(v)',values)


def stars(worker):
    return {k:v for k,v in data(worker).items() if k.startswith('gtn:star:')}


def site_page(ctx,site,tail=''):
    p = ctx.new_page()
    p.goto(SITES[site]+tail)
    h = p.locator(HOST)
    expect(h.locator('.marker')).to_have_count(9)
    h.locator('.directory-launcher').click()
    expect(h.locator('.message-row')).to_have_count(9)
    return p,h,lambda act:h.locator('[data-action="'+act+'"]')


def snapshot(target,out,name):
    if out:
        target.screenshot(path=out/(name+'.png'),animations='disabled')


def assert_fits(p):
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),p.viewport_size


def close_lib(p,lib):
    lib.close()
    p.bring_to_front()


def previous_profile(pw,profile,ext,browser):
    ctx,w,errors,unexpected = launch(pw,profile,ext,browser)
    try:
        store(w,{**PREFS,'gtn:setting:side':'left','gtn:setting:showPreview':False})
        p,h,a = site_page(ctx,'chatgpt')
        version = w.evaluate("chrome.runtime.getManifest().version")
        assert version in ('2.1.1','2.1.0','2.0.0','1.16.0','1.12.1'),version
        expect(h).to_have_attribute('data-version',version)
        a('star').nth(3).click()
        expect(a('star').nth(3)).to_have_attribute('aria-pressed','true')
        if version in ('2.0.0','2.1.0','2.1.1'):
            lib = from_message(ctx,a,4)
            lib.locator('#edit-title').fill('升级前的参考资料')
            lib.locator('#edit-tags').fill('研究,计划')
            for control in ('edit-pin','edit-link','edit-excerpt'):
                lib.locator('#'+control).check()
            lib.locator('#excerpt-text').fill('整理之后仍可查阅的离线摘录')
            lib.locator('#submit').click()
            expect(lib.locator('#modal')).to_be_hidden()
            close_lib(p,lib)
        if version in ('1.16.0','2.0.0','2.1.0','2.1.1'):
            a('mark-reading').click()
            p.locator('#quote').evaluate("""node=>{
                node.scrollIntoView({block:'center'});
                const selection=getSelection(),range=document.createRange();
                range.selectNodeContents(node); selection.removeAllRanges(); selection.addRange(range)
            }""")
            a('annotate').click()
            h.locator('.reading-note').fill('升级后保留的批注')
            a('keep-local').check()
            a('save-note').click()
            expect(h.locator('.annotation-card')).to_contain_text('升级后保留的批注')
        p.wait_for_timeout(220)
        result = data(w)
        assert len(stars(w))==1
        if version in ('1.16.0','2.0.0','2.1.0','2.1.1'):
            assert all(any(k.startswith(prefix) for k in result) for prefix in ['gtn:progress:','gtn:mark:'])
        assert not errors and not unexpected,(errors,unexpected)
        return w.url,result,version
    finally:
        ctx.close()


def migration(ctx,w,previous):
    url,old,version = previous
    assert urlsplit(w.url).netloc == urlsplit(url).netloc
    assert w.evaluate("typeof GTNextWorkspaceCore")=='object',w.url
    current = data(w)
    assert all(current[k]==v for k,v in old.items())
    p,h,a = site_page(ctx,'chatgpt')
    expect(h).to_have_attribute('data-version','2.1.2')
    expect(h).to_have_attribute('data-side','left')
    expect(a('star').nth(3)).to_have_attribute('aria-pressed','true')
    if version in ('1.16.0','2.0.0','2.1.0','2.1.1'):
        expect(a('resume-reading')).to_be_visible()
        a('view-notes').click()
        expect(h.locator('.annotation-card')).to_contain_text('升级后保留的批注')
        a('view-messages').click()
        ok('persistent '+version+' reading position and manual annotation remain usable after the upgrade')
    if version in ('2.0.0','2.1.0','2.1.1'):
        (key,record), = stars(w).items()
        assert record['details'] == {'title':'升级前的参考资料','tags':['研究','计划'],'pinned':True,
            'url':SITES['chatgpt'],'excerpt':'整理之后仍可查阅的离线摘录'}
        lib = from_message(ctx,a,4)
        expect(lib.locator('#edit-title')).to_have_value('升级前的参考资料')
        for control in ('edit-pin','edit-link','edit-excerpt'):
            expect(lib.locator('#'+control)).to_be_checked()
        expect(lib.locator('#excerpt-text')).to_have_value(record['details']['excerpt'])
        expect(lib.locator('.address')).to_have_text(SITES['chatgpt'])
        lib.locator('#cancel').click()
        close_lib(p,lib)
        ok('v2 title, tags, pin, link and offline excerpt reopen after a real in-place update')
        # The remaining scenarios intentionally use one legacy star as their baseline.
        store(w,{key:{'version':1,'savedAt':record['savedAt']}})
    assert data(w)['gtn:setting:showPreview'] is False
    ok(version+' → 2.1.2, same path, same extension ID, loaded worker, persistent settings and star')
    store(w,{'gtn:setting:side':'right','gtn:setting:showPreview':True})
    p.close()


def comparisons(ctx,w,site,out):
    p,h,a = site_page(ctx,site)
    def clip(): return p.evaluate('navigator.clipboard.readText()').replace('\r\n','\n')
    def menu(i): a('row-more').nth(i).click()
    def close(): a('close-sheet').click()
    def pin(i):
        menu(i)
        a('pin-reference').click()
        expect(h.locator('.reference-label')).to_be_visible()
    before = data(w)
    pin(1)
    menu(6)
    a('compare-reference').click()
    expect(h.locator('.compare-a pre')).to_contain_text('question-2')
    expect(h.locator('.compare-b pre')).to_contain_text('question-7')
    assert h.locator('.panel').bounding_box()['width']>820
    a('copy-b').click()
    assert 'question-7' in clip() and 'question-2' not in clip()
    a('swap-reference').click()
    expect(h.locator('.compare-b pre')).to_contain_text('question-2')
    a('compare-diff').click()
    expect(h.locator('.diff-line.remove')).to_contain_text('question-7')
    expect(h.locator('.diff-line.add')).to_contain_text('question-2')
    expect(h.locator('.compare-grid')).to_be_hidden()
    a('compare-both').click()
    a('original-a').click()
    expect(h.locator('.reading-sheet')).to_be_hidden()
    expect(h.locator('.toast')).to_contain_text('提问 7')
    assert h.locator('.panel').bounding_box()['width']<400
    a('return-reading').click()
    ok(site+' compare messages, swap sides, copy one, jump and restore original width')
    a('clear-reference').click()
    a('view-assets').click()
    h.locator('.asset-search').fill('def scale')
    expect(a('asset-preview')).to_have_count(2)
    a('asset-preview').first.click()
    a('pin-reference').click()
    a('asset-preview').last.click()
    a('compare-reference').click()
    expect(h.locator('.compare-a pre')).to_have_text(FIRST)
    expect(h.locator('.compare-b pre')).to_have_text(SECOND)
    a('compare-diff').click()
    expect(h.locator('.diff-line.remove')).to_have_count(1)
    expect(h.locator('.diff-line.add')).to_have_count(2)
    expect(h.locator('.diff-line.same')).to_have_count(2)
    expect(h.locator('.diff-count')).to_have_text('+ 2 / − 1')
    snapshot(h.locator('.panel'),out,site+'-diff')
    a('compare-both').click()
    snapshot(h.locator('.panel'),out,site+'-compare')
    a('copy-a').click()
    assert clip()==FIRST,clip()
    a('original-b').click()
    expect(h.locator('.toast')).to_contain_text('代码')
    assert 0<=p.locator('#snippet7').bounding_box()['y']<=190
    ok(site+' per-block diff, true line numbers, whitespace, exact clipboard text and block navigation')
    p.set_viewport_size({'width':350,'height':620})
    store(w,{'gtn:setting:theme':'dark'})
    a('asset-preview').last.click()
    a('compare-reference').click()
    expect(h.locator('.compare-a pre')).to_be_visible()
    expect(h.locator('.compare-b pre')).to_be_hidden()
    a('compare-b').click()
    expect(h.locator('.compare-b pre')).to_be_visible()
    a('compare-diff').click()
    expect(h.locator('.diff-line')).to_have_count(5)
    assert h.locator('.reading-sheet').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    snapshot(h.locator('.panel'),out,site+'-diff-mobile')
    p.keyboard.press('Escape')
    expect(h.locator('.reading-sheet')).to_be_hidden()
    p.set_viewport_size({'width':1366,'height':840})
    store(w,{'gtn:setting:theme':'light'})
    ok(site+' 350px dark mode, A/B switch, diff, Esc and resize')
    a('asset-preview').last.click()
    a('compare-reference').click()
    p.locator('#snippet2 code').evaluate("n=>n.textContent='updated while comparing'")
    expect(h.locator('.reading-sheet')).to_contain_text('内容已变化')
    expect(a('copy-a')).to_have_count(0)
    close()
    a('clear-reference').click()
    a('view-messages').click()
    expect(h.locator('.message-row')).to_have_count(9)
    ok(site+' edited code invalidates an open comparison and removes stale copy actions')
    a('pick-mode').click()
    h.locator('.range-field').fill('7,2')
    a('add-range').click()
    a('replies-only').check()
    a('preview-picked').click()
    a('handoff').click()
    for key,value in [('goal','比较两次运行结果'),('confirmed','已核对训练集'),('todo','检查下一步参数')]:
        h.locator('[data-field='+key+']').fill(value)
    preview = h.locator('.context-preview pre').text_content()
    for word in ('比较两次运行结果','已核对训练集','检查下一步参数','result-2','result-7'): assert word in preview
    for private in ('question-','result-3',SITES[site],'gtn:star:','DRAFT'): assert private not in preview
    assert preview.index('result-2')<preview.index('result-7')
    snapshot(h.locator('.panel'),out,site+'-handoff')
    wins = len(ctx.pages)
    a('copy-context').click()
    assert clip()==preview
    assert len(ctx.pages)==wins and p.locator('#draft').input_value()=='DRAFT'
    assert all('比较两次运行结果' not in json.dumps(v,ensure_ascii=False) for v in data(w).values())
    ok(site+' hand-off preview equals clipboard in conversation order, no hidden prompts, site composer changes or external tabs')
    p.locator('#answer-7 p').evaluate("node=>node.textContent='a new revision with the same ID'")
    expect(h.locator('.reading-sheet')).to_contain_text('内容已变化')
    expect(a('copy-context')).to_have_count(0)
    close()
    a('clear-picks').click()
    a('pick-mode').click()
    pin(3)
    p.evaluate("history.pushState({},'',location.pathname+'-second')")
    expect(h.locator('.reference-label')).to_have_count(0)
    expect(h.locator('[data-field=goal]')).to_have_count(0)
    assert {k:v for k,v in data(w).items() if not k.startswith('gtn:setting:')} == {k:v for k,v in before.items() if not k.startswith('gtn:setting:')}
    ok(site+' regeneration blocks stale hand-off, SPA switch clears reference and transient data')
    p.close()


def from_message(ctx,a,n):
    a('row-more').nth(n-1).click()
    with ctx.expect_page() as opened:
        a('organize-star').click()
    lib = opened.value
    expect(lib.locator('#modal')).to_be_visible()
    assert '#' not in lib.url and lib.url.endswith('/popup/library.html')
    return lib


def library_flow(ctx,w,site,out):
    p,h,a = site_page(ctx,site,'?utm_source=private&token=not-to-save#anchor')
    title = '可复现训练步骤' if site=='chatgpt' else '实验记录与参数核对'
    checkpoint = stars(w)
    n = 7 if site=='chatgpt' else 5
    a('star').nth(n-1).click()
    expect(a('star').nth(n-1)).to_have_attribute('aria-pressed','true')
    p.wait_for_timeout(120)
    initial = stars(w)
    key, = set(initial)-set(checkpoint)
    assert set(initial[key])=={'version','savedAt'} and initial[key]['version']==1
    ok(site+' ordinary star stores only version and timestamp with a fingerprint key')
    lib = from_message(ctx,a,n)
    def loc(id): return lib.locator('#'+id)
    def cards(): return loc('cards').locator('article')
    def item(): return cards().filter(has_text=title)
    def cmd(target,action):return target.locator('[data-action="'+action+'"]')
    def dialog_done():expect(loc('modal')).to_be_hidden()
    for control in ['edit-link','edit-excerpt','edit-pin']:
        expect(loc(control)).not_to_be_checked()
    assert loc('excerpt-text').input_value()=='' and not loc('excerpt-text').is_visible()
    loc('edit-title').fill('仅测试取消')
    loc('edit-link').check()
    loc('edit-excerpt').check()
    expect(loc('excerpt-text')).to_have_value(f'第 {n} 个任务 · question-{n}')
    loc('cancel').click()
    dialog_done()
    assert stars(w)==initial
    ok(site+' both opt-ins start off, preview/cancel never writes or promotes a bare star')
    close_lib(p,lib)
    lib = from_message(ctx,a,n)
    loc('edit-title').fill(title)
    loc('edit-tags').fill('项目，模型, 项目,Model,model')
    loc('edit-pin').check()
    loc('edit-link').check()
    expect(lib.locator('.address')).to_have_text(SITES[site])
    loc('edit-excerpt').check()
    expect(loc('excerpt-text')).to_have_value(f'第 {n} 个任务 · question-{n}')
    loc('excerpt-text').fill(SNIP+'\n'+LONG+'\n'+f'question-{n}')
    snapshot(loc('modal'),out,site+'-organize')
    loc('submit').click()
    dialog_done()
    expect(item()).to_have_count(1)
    value = stars(w)[key]
    assert value['version']==2 and value['savedAt']==initial[key]['savedAt']
    d = value['details']
    assert d['title']==title and d['tags']==['项目','模型','Model'] and d['pinned']
    assert d['url']==SITES[site] and '#anchor' not in str(d) and 'not-to-save' not in str(d)
    assert d['excerpt'].startswith(SNIP)
    ok(site+' enriched star preserves date, deduplicates tags and strips URL query/fragment')
    lib.reload()
    expect(item()).to_have_count(1)
    expect(item().locator('pre')).to_have_text(d['excerpt'])
    loc('query').fill('model '+LONG[:4]+' question-'+str(n))
    expect(cards()).to_have_count(1)
    loc('query').fill('does not exist')
    expect(cards()).to_have_count(0)
    expect(loc('reset')).to_be_visible()
    loc('reset').click()
    cmd(lib,'category-'+site).click()
    expect(cards()).to_have_count(1)
    cmd(item(),'scope').click()
    expect(item()).to_have_count(1)
    loc('reset').click()
    cmd(lib,'category-excerpt').click()
    expect(item()).to_have_count(1)
    loc('reset').click()
    cmd(item(),'filter-tag').first.click()
    expect(loc('summary')).to_contain_text('项目')
    loc('reset').click()
    cmd(item(),'pin').click()
    expect(cmd(item(),'pin')).to_have_attribute('aria-pressed','false')
    cmd(item(),'pin').click()
    expect(cmd(item(),'pin')).to_have_attribute('aria-pressed','true')
    assert_fits(lib)
    ok(site+' persistent cross-chat search, tags, same conversation, platform filter and pin toggle')
    cmd(item(),'edit').click()
    loc('edit-tags').fill(','.join(str(i) for i in range(13)))
    loc('submit').click()
    expect(loc('warning')).to_contain_text('12')
    assert stars(w)[key]==value
    loc('edit-tags').fill('研究,进度')
    loc('submit').click()
    dialog_done()
    expect(item()).to_contain_text('进度')
    ok(site+' tag limit retains open editor and allows correction without data loss')
    cmd(item(),'edit').click()
    loc('edit-title').fill('过期窗口改动')
    concurrent = stars(w)[key]
    concurrent['details']['tags'].append('并行')
    store(w,{key:concurrent})
    expect(item()).to_contain_text('并行')
    loc('submit').click()
    expect(loc('warning')).to_contain_text('别处')
    assert stars(w)[key]==concurrent
    loc('cancel').click()
    ok(site+' another window editing a star invalidates the first draft without overwriting newer data')
    cmd(item(),'copy').click()
    expect(loc('notice')).to_contain_text('已复制')
    p.bring_to_front()  # Read with the test site's permission, never grant it to the extension.
    assert p.evaluate('navigator.clipboard.readText()').replace('\r\n','\n')==d['excerpt']
    lib.bring_to_front()
    with ctx.expect_page() as opening:
        cmd(item(),'open-source').click()
    dest = opening.value
    dest.wait_for_load_state('load')
    assert dest.url==SITES[site],dest.url
    dest.wait_for_function('()=>scrollY>850',timeout=12000)
    prompt = dest.locator('.query-text-line').nth(n-1)
    assert 0<=prompt.bounding_box()['y']<=230,prompt.bounding_box()
    dest.close()
    lib.bring_to_front()
    ok(site+' excerpt clipboard and cross-tab jump to the exact selected message without adding URL data')
    cmd(item(),'edit').click()
    loc('edit-excerpt').uncheck()
    loc('submit').click()
    dialog_done()
    assert stars(w)[key]['details'].get('excerpt') is None
    assert stars(w)[key]['details']['url']==SITES[site]
    expect(cmd(item(),'copy')).to_have_count(0)
    cmd(item(),'edit').click()
    expect(loc('edit-excerpt')).to_be_disabled()
    loc('cancel').click()
    ok(site+' removing the excerpt retains the link and disallows reconstructing missing text offline')
    close_lib(p,lib)
    lib=from_message(ctx,a,n)
    expect(loc('edit-link')).to_be_checked()
    loc('edit-excerpt').check()
    expect(loc('excerpt-text')).to_have_value(f'第 {n} 个任务 · question-{n}')
    loc('edit-link').uncheck()
    loc('submit').click()
    dialog_done()
    assert 'url' not in stars(w)[key]['details'] and stars(w)[key]['details']['excerpt']
    expect(cmd(item(),'open-source')).to_have_count(0)
    close_lib(p,lib)
    ok(site+' excerpt-only save drops the URL without erasing the other fields')
    lib = from_message(ctx,a,n)
    loc('edit-link').check()
    loc('excerpt-text').fill('复查版本差异，保留原始代码和测试记录。\n训练批次、随机种子和验证集需保持一致。' if site=='chatgpt' else '将检索范围切换到回复，核对第二轮和第七轮的参数差异。')
    loc('submit').click()
    dialog_done()
    current = stars(w)
    close_lib(p,lib)
    lib=from_message(ctx,a,n)
    loc('edit-title').fill('不应写入另一会话')
    p.goto(SITES[site]+'-second')
    loc('submit').click()
    expect(loc('warning')).to_contain_text('原文不可用')
    assert stars(w)==current
    loc('cancel').click()
    close_lib(p,lib)
    ok(site+' navigation in the source tab invalidates an unsaved editor')
    p.goto(SITES[site])
    h.locator('.directory-launcher').click()
    expect(a('star').nth(n-1)).to_have_attribute('aria-pressed','true')
    p.once('dialog',lambda d:d.dismiss())
    a('star').nth(n-1).click()
    assert stars(w)==current
    a('filter-stars').click()
    with ctx.expect_page() as opened:
        a('open-library').click()
    lib = opened.value
    expect(item()).to_have_count(1)
    expect(loc('modal')).to_be_hidden()
    close_lib(p,lib)
    ok(site+' cancel removal from the message rail, open library from starred list without a new draft')
    if site=='chatgpt':
        p.goto(SITES[site]+'?temporary-chat=true')
        h.locator('.directory-launcher').click()
        a('row-more').first.click()
        expect(a('organize-star')).to_be_disabled()
        assert stars(w)==current
        ok('temporary chat cannot be persisted through the editor')
    p.close()
    return key


def check_backup(ctx,w,keys,out):
    base = w.url.split('/src/')[0]
    lib = ctx.new_page()
    lib.goto(base+'/popup/library.html')
    lib.set_viewport_size({'width':1240,'height':870})
    def loc(id): return lib.locator('#'+id)
    def action(name): return lib.locator('[data-action="'+name+'"]')
    def send(payload):
        loc('import-file').set_input_files({'name':'test.json','mimeType':'application/json',
            'buffer':json.dumps(payload,ensure_ascii=False).encode('utf-8')})
    def download():
        with lib.expect_download() as downloading: loc('submit').click()
        return json.loads(Path(downloading.value.path()).read_text('utf-8'))
    saved = stars(w)
    expect(lib.locator('article')).to_have_count(len(saved))
    assert len({k.split(':')[2] for k in keys})==2
    snapshot(lib,out,'library')
    loc('export').click()
    expect(loc('backup-links')).not_to_be_checked()
    expect(loc('backup-excerpts')).not_to_be_checked()
    backup = download()
    assert backup['version']==2 and len(backup['entries'])==len(saved)
    basic = dict(backup['entries'])
    for k in keys:
        assert 'url' not in basic[k]['details'] and 'excerpt' not in basic[k]['details']
        assert basic[k]['details']['title']==saved[k]['details']['title']
    ok('v2 backup defaults to labels and pins without links or excerpts')
    action('category-chatgpt').click()
    loc('export').click()
    loc('backup-filter').check()
    loc('backup-excerpts').check()
    subset = download()
    assert len(subset['entries'])==1 and subset['entries'][0][0]==keys[0]
    assert subset['entries'][0][1]['details'].get('excerpt') and 'url' not in subset['entries'][0][1]['details']
    loc('reset').click()
    ok('filtered export includes exactly one item and respects independent sensitive fields')
    loc('export').click()
    loc('backup-links').check()
    loc('backup-excerpts').check()
    expect(loc('fields')).to_contain_text('地址 2 · 摘录 2')
    snapshot(loc('modal'),out,'backup')
    full = download()
    assert dict(full['entries'])==saved
    send(full)
    expect(loc('submit')).to_be_disabled()
    expect(loc('fields')).to_contain_text('跳过 '+str(len(saved)))
    loc('cancel').click()
    assert stars(w)==saved
    ok('full JSON backup round-trips all fields, duplicate import is non-destructive')
    first = keys[0]
    bad = json.loads(json.dumps(full))
    dict(bad['entries'])[first]['details']['url']='https://unrelated.example.test/c/other'
    send(bad)
    expect(loc('notice')).to_contain_text('备份无效')
    expect(loc('modal')).to_be_hidden()
    assert stars(w)==saved
    ok('a single invalid destination rejects the entire import without changing existing items')
    lib.locator('[data-id="'+first+'"] [data-action=delete]').click()
    expect(loc('cancel')).to_be_focused()
    lib.keyboard.press('Enter')
    expect(loc('modal')).to_be_hidden()
    expect(lib.locator('[data-id="'+first+'"] [data-action=delete]')).to_be_focused()
    assert stars(w)==saved
    lib.locator('[data-id="'+first+'"] [data-action=delete]').click()
    loc('submit').click()
    expect(lib.locator('article')).to_have_count(len(saved)-1)
    assert first not in stars(w)
    send(full)
    expect(loc('fields')).to_contain_text('新增 1')
    expect(loc('fields')).to_contain_text('地址 1 · 摘录 1')
    loc('cancel').click()
    assert first not in stars(w)
    send(full)
    loc('submit').click()
    expect(lib.locator('article')).to_have_count(len(saved))
    assert stars(w)==saved
    ok('explicit delete, cancellation and restoring a missing bookmark with preview counts')
    w.evaluate('keys=>chrome.storage.local.remove(keys)',keys)
    expect(lib.locator('article')).to_have_count(len(saved)-2)
    v1 = {'format':full['format'],'version':1,'entries':[[k,{'version':1,'savedAt':saved[k]['savedAt']} ] for k in keys]}
    send(v1)
    expect(loc('fields')).to_contain_text('新增 2')
    loc('submit').click()
    expect(lib.locator('article')).to_have_count(len(saved))
    assert all(stars(w)[k]['version']==1 for k in keys)
    send(full)
    expect(loc('fields')).to_contain_text('补充 2')
    loc('submit').click()
    expect(loc('modal')).to_be_hidden()
    assert stars(w)==saved
    ok('v1 import followed by v2 enriches only bare records and preserves their saved dates')
    # Deliberately change a candidate between preview and confirmation.
    w.evaluate('key=>chrome.storage.local.remove(key)',first)
    expect(lib.locator('article')).to_have_count(len(saved)-1)
    send(full)
    expect(loc('submit')).to_be_enabled()
    store(w,{first:saved[first]})
    expect(lib.locator('article')).to_have_count(len(saved))
    loc('submit').click()
    expect(loc('warning')).to_contain_text('别处')
    loc('cancel').click()
    assert stars(w)==saved
    ok('second-tab changes invalidate an import preview before it writes')
    lib.set_viewport_size({'width':350,'height':660})
    for language in LANGUAGES:
        store(w,{'gtn:setting:language':language,'gtn:setting:theme':'dark'})
        expect(lib.locator('html')).to_have_attribute('lang',language)
        expect(lib.locator('html')).to_have_attribute('data-theme','dark')
        assert_fits(lib)
        if language not in ('zh-CN','zh-TW'):
            assert lib.locator('h1').inner_text()!='收藏中心'
        expect(loc('query')).to_have_attribute('aria-label',loc('query').get_attribute('placeholder'))
        lib.locator('article').first.locator('[data-action=edit]').click()
        expect(loc('modal')).to_be_visible()
        assert loc('modal').evaluate('el=>el.scrollWidth<=el.clientWidth+1'),language
        lib.keyboard.press('Escape')
        expect(loc('modal')).to_be_hidden()
        assert all(lib.locator('article').nth(i).evaluate('n=>n.scrollWidth<=n.clientWidth+1') for i in range(len(saved)))
        if language=='zh-CN':
            lib.evaluate('window.scrollTo(0,0)')
            snapshot(lib,out,'library-mobile')
        if language=='de':snapshot(lib,out,'library-de')
        ok('library, editing dialog, 350px dark mode, keyboard dismissal and locale '+language)
    store(w,{**PREFS,'gtn:setting:theme':'light'})
    lib.close()
    options = ctx.new_page()
    options.goto(base+'/popup/options.html')
    options.locator('#tab-advanced').click()
    options.locator('#bookmark-details summary').click()
    with options.expect_download() as downloading:
        options.locator('#export-bookmarks').click()
    old = json.loads(Path(downloading.value.path()).read_text(encoding='utf-8'))
    assert old['version']==1 and all(set(e[1])=={'version','savedAt'} for e in old['entries'])
    options.once('dialog',lambda dialog:dialog.accept())
    options.locator('#import-file').set_input_files({'name':'legacy.json','mimeType':'application/json',
        'buffer':json.dumps(old,ensure_ascii=False).encode()})
    expect(options.locator('#notice')).to_contain_text('已导入 0')
    assert stars(w)==saved
    ok('legacy popup export contains no rich metadata, legacy import cannot erase an enriched record')
    options.locator('#diagnostic-details summary').click()
    with options.expect_download() as downloading:
        options.locator('#export-diagnostics').click()
    diagnostic = Path(downloading.value.path()).read_text(encoding='utf-8')
    assert all(token not in diagnostic for token in [*keys,*SITES.values(),'可复现训练步骤','并行','实验记录与参数核对','result-','question-'])
    ok('diagnostics exclude titles, tags, message text, addresses and fingerprints')
    options.close()


def settings_check(ctx,w,out):
    base = w.url.split('/src/')[0]
    p,h,a = site_page(ctx,'chatgpt')
    g,gh,ga = site_page(ctx,'gemini')
    opt = ctx.new_page()
    opt.goto(base+'/popup/options.html')
    field = lambda key:opt.locator('#'+key)
    with ctx.expect_page() as tab:field('open-library').click()
    lib = tab.value
    expect(lib.locator('h1')).to_have_text('收藏中心')
    lib.close()
    field('tab-advanced').click()
    field('chatgptEnabled').uncheck()
    expect(h.locator('.directory-launcher')).to_be_hidden()
    expect(gh.locator('.directory-launcher')).to_be_visible()
    expect(h.locator('.message-row')).to_have_count(0)
    field('chatgptEnabled').check()
    expect(h.locator('.message-row')).to_have_count(9)
    field('geminiEnabled').uncheck()
    expect(gh.locator('.directory-launcher')).to_be_hidden()
    expect(h.locator('.directory-launcher')).to_be_visible()
    field('enabled').uncheck()
    expect(h.locator('.directory-launcher')).to_be_hidden()
    field('enabled').check()
    expect(gh.locator('.directory-launcher')).to_be_hidden()
    expect(h.locator('.directory-launcher')).to_be_visible()
    field('geminiEnabled').check()
    expect(gh.locator('.message-row')).to_have_count(9)
    ok('master control, two independent site controls, in-place recovery with existing directory open')
    field('key-toggle').select_option('Alt+Shift+F')
    expect(field('notice')).to_contain_text('不能相同')
    expect(field('key-toggle')).to_have_value('Alt+Shift+T')
    field('key-toggle').select_option('Alt+Shift+J')
    expect(h.locator('.directory-launcher')).to_have_attribute('title','收起消息目录 · Alt+Shift+J')
    field('key-search').select_option('Alt+Shift+K')
    opt.reload()
    field('tab-advanced').click()
    expect(field('key-toggle')).to_have_value('Alt+Shift+J')
    expect(field('key-search')).to_have_value('Alt+Shift+K')
    snapshot(opt,out,'settings')
    ok('duplicate shortcut rejected and custom pair survives settings-page reload')
    for page,host in [(p,h),(g,gh)]:
        page.bring_to_front()
        page.keyboard.press('Alt+Shift+J')
        expect(host.locator('.panel')).to_be_hidden()
        page.keyboard.press('Alt+Shift+T')
        expect(host.locator('.panel')).to_be_hidden()
        page.keyboard.press('Alt+Shift+K')
        expect(host.locator('.search-input')).to_be_focused()
        page.keyboard.press('Alt+Shift+J')
        expect(host.locator('.panel')).to_be_hidden()
        page.locator('#draft').focus()
        page.locator('#draft').evaluate("""n=>n.dispatchEvent(new KeyboardEvent('keydown',{
            code:'KeyK',altKey:true,shiftKey:true,isComposing:true,bubbles:true,composed:true}))""")
        expect(host.locator('.panel')).to_be_hidden()
        assert page.locator('#draft').input_value()=='DRAFT'
    ok('both sites use new shortcuts inside and outside the shadow root; old mapping and IME confirmation do nothing')
    opt.bring_to_front()
    field('keyboard').uncheck()
    expect(field('key-toggle')).to_be_disabled()
    p.bring_to_front()
    p.keyboard.press('Alt+Shift+K')
    expect(h.locator('.panel')).to_be_hidden()
    opt.bring_to_front()
    before = stars(w)
    opt.once('dialog',lambda dialog:dialog.accept())
    field('reset-settings').click()
    expect(field('key-search')).to_have_value('Alt+Shift+F')
    expect(field('keyboard')).to_be_checked()
    expect(field('chatgptEnabled')).to_be_checked()
    expect(field('geminiEnabled')).to_be_checked()
    assert stars(w)==before
    p.bring_to_front()
    p.keyboard.press('Alt+Shift+F')
    expect(h.locator('.search-input')).to_be_focused()
    ok('keyboard disable and reset restore defaults without modifying either site’s stars')
    for q in (p,g,opt):q.close()


def reliability(ctx,w,out):
    base = w.url.split('/src/')[0]
    saved = stars(w)
    p,h,a = site_page(ctx,'chatgpt','-second')
    lib=from_message(ctx,a,2)
    lib.keyboard.press('Escape')
    expect(lib.locator('#modal')).to_be_hidden()
    assert stars(w)==saved
    close_lib(p,lib)
    lib=from_message(ctx,a,2)
    lib.locator('#edit-title').fill('仅标题，不保存地址或摘录')
    lib.locator('#edit-tags').fill('A,a，中国')
    lib.locator('#submit').click()
    expect(lib.locator('#modal')).to_be_hidden()
    expect(a('star').nth(1)).to_have_attribute('aria-pressed','true')
    key, = set(stars(w))-set(saved)
    details = stars(w)[key]['details']
    assert set(details)=={'title','tags','pinned'} and details['tags']==['A','中国']
    assert not h.evaluate("n=>n.shadowRoot.textContent.includes('仅标题，不保存地址或摘录')")
    close_lib(p,lib)
    p.once('dialog',lambda dialog:dialog.accept())
    a('star').nth(1).click()
    expect(a('star').nth(1)).to_have_attribute('aria-pressed','false')
    assert stars(w)==saved
    ok('new unstarred message, cancellation, title-only save, hidden private metadata and confirmed unstar')
    # The long selection must be reviewed and can be edited before storage.
    p.locator('#answer-2 p').evaluate("n=>n.textContent='long-reply-'+'长'.repeat(4600)")
    h.locator('.search-input').fill('long-reply-')
    expect(h.locator('.message-row')).to_have_count(1)
    lib=from_message(ctx,a,1)
    lib.locator('#edit-excerpt').check()
    expect(lib.locator('#fields')).to_contain_text('4,000')
    assert 3999<=len(lib.locator('#excerpt-text').input_value())<=4000
    lib.locator('#excerpt-text').fill('手动缩短的内容')
    lib.locator('#submit').click()
    expect(lib.locator('#modal')).to_be_hidden()
    key, = set(stars(w))-set(saved)
    assert stars(w)[key]['details']['excerpt']=='手动缩短的内容'
    assert 'long-reply-' not in str(stars(w))
    w.evaluate('key=>chrome.storage.local.remove(key)',key)
    close_lib(p,lib)
    p.close()
    ok('long reply warns about the 4,000-character limit and saves only the manually reviewed text')
    lib=ctx.new_page()
    lib.goto(base+'/popup/library.html')
    loc=lambda name:lib.locator('#'+name)
    rows=lib.locator('article')
    expect(rows).to_have_count(len(saved))
    first=next(k for k in saved if saved[k].get('details',{}).get('excerpt'))
    card=lib.locator('[data-id="'+first+'"]')
    lib.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('test')}},configurable:true})")
    card.locator('[data-action=copy]').click()
    expect(lib.locator('.manual')).to_have_value(saved[first]['details']['excerpt'])
    assert lib.locator('.manual').evaluate('n=>n.selectionStart===0 && n.selectionEnd===n.value.length')
    loc('cancel').click()
    lib.evaluate('delete navigator.clipboard')
    ok('clipboard refusal selects only the requested excerpt for manual copying')
    # A hostile-looking string in a legitimate import must remain literal text.
    suspicious = '<img src=x onerror=window.bad=1>'
    test_key = 'gtn:star:aaaaabbbbbcccccd:1111111111111111'
    record = {'version':2,'savedAt':1234,'details':{'title':suspicious,'tags':['<b>demo</b>'],'pinned':False,
        'excerpt':'<script>window.bad=2</script>'}}
    loc('import-file').set_input_files({'name':'test.json','mimeType':'application/json','buffer':json.dumps({
        'format':'gpt-timeline-next-bookmarks','version':2,'entries':[[test_key,record]]}).encode('utf-8')})
    loc('submit').click()
    expect(rows).to_have_count(len(saved)+1)
    sample=lib.locator('[data-id="'+test_key+'"]')
    expect(sample.locator('h3')).to_have_text(suspicious)
    assert not sample.locator('img,script,b').count() and not lib.evaluate('Boolean(window.bad)')
    w.evaluate('key=>chrome.storage.local.remove(key)',test_key)
    expect(rows).to_have_count(len(saved))
    ok('import preview and cards show markup-like titles, tags and excerpts as literal text')
    generated = {'gtn:star:5555555555555555:'+format(i,'016x'):{'version':2,'savedAt':i+10,
        'details':{'title':'压力测试 '+str(i),'tags':['分类'+str(i%9)],'pinned':False}} for i in range(1000)}
    store(w,generated)
    expect(rows).to_have_count(36)
    expect(loc('paging')).to_be_visible()
    loc('next').click()
    expect(loc('page')).to_contain_text('2 / ')
    loc('sort').select_option('oldest')
    expect(loc('page')).to_contain_text('1 / ')
    loc('query').fill('压力测试 999')
    expect(rows).to_have_count(1)
    expect(rows.first).to_contain_text('压力测试 999')
    loc('reset').click()
    expect(rows).to_have_count(36)
    w.evaluate('keys=>chrome.storage.local.remove(keys)',list(generated))
    expect(rows).to_have_count(len(saved))
    ok('1,000 additional local bookmarks, 36 cards per page, paging, sorting, mixed search and reset')
    # Fill only the temporary test profile, leaving enough room for a small retry.
    original = saved[first]
    card.locator('[data-action=edit]').click()
    loc('excerpt-text').fill('测'*3900)
    try:
        remaining = w.evaluate("""async()=>{const l=chrome.storage.local;
          const free=l.QUOTA_BYTES-await l.getBytesInUse(null);
          await l.set({'test:capacity':'x'.repeat(free-750)});
          return l.QUOTA_BYTES-await l.getBytesInUse(null)}""")
        assert 0<remaining<1024,remaining
        loc('submit').click()
        expect(loc('warning')).to_contain_text('存储空间')
        assert w.evaluate("async k=>(await chrome.storage.local.get(k))[k]",first)==original
        assert loc('excerpt-text').input_value()=='测'*3900
    finally:
        w.evaluate("()=>chrome.storage.local.remove('test:capacity')")
    loc('excerpt-text').fill(original['details']['excerpt'])
    loc('submit').click()
    expect(loc('modal')).to_be_hidden()
    assert stars(w)==saved
    ok('real storage quota failure keeps the original and the editable draft, retry succeeds after space is freed')
    lib.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium',type=Path)
    parser.add_argument('--extension',type=Path,default=ROOT)
    parser.add_argument('--previous',type=Path,help='Optional unpacked 1.12.1, 1.16.0, 2.0.0, 2.1.0 or 2.1.1 directory for a real upgrade check.')
    parser.add_argument('--out',type=Path)
    args = parser.parse_args()
    if args.out: args.out.mkdir(exist_ok=True,parents=True)
    expect.set_options(timeout=6000)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temp,sync_playwright() as pw:
        profile = Path(temp)/'profile'
        previous = None
        ext = args.extension.resolve()
        if args.previous:
            scratch = Path(temp)/'extension'
            shutil.copytree(args.previous.resolve(),scratch)
            previous = previous_profile(pw,profile,scratch,args.chromium)
            # Replace only the test copy on a clean path, preserving its extension ID.
            scratch.rename(Path(temp)/'old-runtime')
            shutil.copytree(ext,scratch,ignore=shutil.ignore_patterns('output','.git','__pycache__','results'))
            ext = scratch
        ctx,w,errors,unexpected = launch(pw,profile,ext,args.chromium)
        try:
            print('BROWSER',ctx.browser.version if ctx.browser else 'Chromium',flush=True)
            if previous: migration(ctx,w,previous)
            store(w,PREFS)
            for site in SITES: comparisons(ctx,w,site,args.out)
            keys = [library_flow(ctx,w,site,args.out) for site in SITES]
            check_backup(ctx,w,keys,args.out)
            settings_check(ctx,w,args.out)
            reliability(ctx,w,args.out)
            assert not errors and not unexpected,(errors,unexpected[:4])
            ok('no uncaught page exceptions or unexpected HTTP requests')
            if args.out: (args.out/'checks.json').write_text(json.dumps(checks,indent=2,ensure_ascii=False),encoding='utf-8')
            print('RESULT',len(checks),'passed',flush=True)
        except Exception:
            if args.out:
                for i,p in enumerate(ctx.pages):
                    try:p.screenshot(path=args.out/f'failure-{i}.png',timeout=2000)
                    except Exception:pass
            raise
        finally:
            ctx.close()


if __name__ == '__main__':
    main()
