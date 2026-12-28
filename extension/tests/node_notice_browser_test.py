"""v1.8.2 default view and node notice checks in local Chromium fixtures only."""
import argparse,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
def read(path):return (ROOT/path).read_text(encoding='utf-8')
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--chromium');args=parser.parse_args()
    results=[]
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,executable_path=args.chromium)
        page=browser.new_page(viewport={'width':1280,'height':800},locale='zh-CN',reduced_motion='reduce')
        page.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',read('demo/index.html'),flags=re.S))
        page.add_style_tag(content=read('demo/demo.css'))
        for f in ['demo/fixture.js','tests/browser-mock.js','src/i18n.js','src/core.js','src/loaded-index.js','src/adapter.js','src/navigation-core.js','src/navigation.js','src/preview-guard.js','vendor/marked/marked.umd.js','src/reading-core.js','src/reading-dom.js','src/annotations.js','src/workspace-core.js','src/workspace.js','src/reading-tools.js','src/styles.js']:
            page.add_script_tag(content=read(f))
        page.evaluate("globalThis.__testLocation={href:'https://chatgpt.com/c/notice-test'}; GTNFixture.setLayout('modern',8,'notice')")
        page.add_script_tag(content='((location)=>{'+read('src/content.js')+'})(globalThis.__testLocation);')
        ui=page.locator('#gpt-timeline-next-root')
        def check(name,fn):
            fn();results.append({'name':name,'status':'passed'});print('PASS',name,flush=True)
        def setting(key,value):page.evaluate('([k,v])=>chrome.storage.local.set({["gtn:setting:"+k]:v})',[key,value])
        def defaults():
            expect(ui.locator('.marker')).to_have_count(8)
            assert ui.locator('.marker[data-role=assistant]').count()==0
            page.evaluate("GTNTest.send('GTN_OPEN')")
            expect(ui.locator('.scope-select')).to_have_value('user')
        check('Fresh install defaults to questions in rail and outline',defaults)
        def explicit_choice():
            setting('includeAssistant',True);expect(ui.locator('.marker')).to_have_count(16)
            setting('theme','dark');expect(ui.locator('.marker')).to_have_count(16)
            setting('includeAssistant',False);expect(ui.locator('.marker')).to_have_count(8)
        check('Explicit all-message choice survives unrelated settings changes',explicit_choice)
        ui.locator('[data-action=close]').click()
        def toast_geometry(side='right'):
            setting('side',side)
            node=ui.locator('.marker').nth(4);node.click(force=True)
            toast=ui.locator('.toast-node');expect(toast).to_be_visible();expect(toast).to_contain_text('已定位到提问')
            n=node.bounding_box();b=toast.bounding_box();assert n and b
            assert abs((b['y']+b['height']/2)-(n['y']+n['height']/2))<=2,(b,n)
            if side=='right':assert b['x']+b['width']<=n['x']-8,(b,n)
            else:assert b['x']>=n['x']+n['width']+8,(b,n)
            assert b['x']>=8 and b['x']+b['width']<=page.viewport_size['width']-8
            return toast
        check('Successful jump notice is left of its corresponding node',toast_geometry)
        page.screenshot(path=str(ROOT/'tests/results/node-notice-v182.png'))
        check('Left dock uses visible inward side without clipping',lambda:toast_geometry('left'))
        def resized():
            setting('side','right');toast_geometry();page.set_viewport_size({'width':420,'height':650})
            page.wait_for_timeout(200)
            b=ui.locator('.toast-node').bounding_box();assert b and b['x']>=8 and b['x']+b['width']<=412
            page.mouse.move(200,300);page.mouse.wheel(0,150)
            expect(ui.locator('.toast-node')).to_be_hidden()
        check('Resize keeps notice onscreen; manual browsing clears it',resized)
        def languages():
            page.set_viewport_size({'width':1280,'height':800})
            for lang in ['zh-CN','zh-TW','en','ja','ko','es','fr','de']:
                setting('language',lang);node=ui.locator('.marker').nth(3);node.click(force=True)
                toast=ui.locator('.toast-node');expect(toast).to_be_visible();b=toast.bounding_box();n=node.bounding_box()
                assert b and n and b['x']+b['width']<=n['x']-8 and abs(b['y']+b['height']/2-n['y']-n['height']/2)<=2
        check('All eight notice languages remain anchored to the selected node',languages)
        browser.close()
    (ROOT/'tests/results/node-notice-results.json').write_text(json.dumps({'tests':results,'passed':len(results),'failed':0},ensure_ascii=False,indent=2),encoding='utf-8')
if __name__=='__main__':main()
