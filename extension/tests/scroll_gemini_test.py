#!/usr/bin/env python3
"""Gemini manual-scroll regressions using LOCAL DOM fixtures and mocked Chrome APIs."""
from __future__ import annotations
import argparse,json,time,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
import gemini_browser_test as gb

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--chromium',required=True)
    ap.add_argument('--baseline',type=Path)
    args=ap.parse_args()
    if args.baseline:
        gb.read=lambda name:(args.baseline/name).read_text(encoding='utf-8')
    results=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox'])
        context=browser.new_context(viewport={'width':1440,'height':950},locale='zh-CN',reduced_motion='reduce')
        def run(name,fn):
            h=None
            try:
                h=gb.Harness(context);fn(h);h.close()
                result={'name':name,'status':'passed'}
                print('PASS',name,flush=True)
            except Exception as exc:
                traceback.print_exc()
                result={'name':name,'status':'failed','error':str(exc)}
                if h and not h.page.is_closed():h.page.close()
            results.append(result)
        def manual(h,kind):
            h.rows.nth(8).locator('.message-link').focus();h.page.keyboard.press('Enter');h.page.wait_for_timeout(70)
            root=h.page.locator('infinite-scroller[data-test-id="chat-history-container"]')
            if kind=='wheel':h.page.mouse.move(500,400);h.page.mouse.wheel(0,220)
            elif kind=='touch':root.dispatch_event('touchstart');h.page.evaluate('GF.root.scrollTop+=220')
            else:root.evaluate('e=>{e.tabIndex=-1;e.focus({preventScroll:true})}');h.page.keyboard.press('PageDown')
            h.page.wait_for_timeout(180);before=h.top();calls=h.page.evaluate('GF.scrollCalls')
            # The click may have already completed during input dispatch. In
            # either case the new reading position must survive every later scan.
            navigation=h.send()['navigation']
            assert navigation['stage'] in ('cancelled','success'),navigation
            h.page.wait_for_timeout(1200)
            assert abs(h.top()-before)<=2,(before,h.top())
            assert h.page.evaluate('GF.scrollCalls')==calls
            assert h.page.evaluate('GF.seekMessages')==0
        for kind in ['wheel','touch','keyboard']:
            run('Gemini alignment yields to '+kind,lambda h,k=kind:manual(h,k))
        def rapid(h):
            h.rows.nth(2).locator('.message-link').focus();h.page.keyboard.press('Enter');h.page.wait_for_timeout(70)
            h.rows.nth(12).locator('.message-link').focus();h.page.keyboard.press('Enter');h.wait_success()
            before=h.top();calls=h.page.evaluate('GF.scrollCalls');h.page.wait_for_timeout(1300)
            assert abs(h.top()-before)<=2,(before,h.top())
            assert h.page.evaluate('GF.scrollCalls')==calls
        run('Gemini rapid second destination keeps ownership of the viewport',rapid)
        def close_race(h,kind):
            h.page.evaluate('GF.root.scrollTop=1000');h.scan();h.page.evaluate('GF.openPreview(false)');h.page.wait_for_timeout(120)
            before=h.page.evaluate("kind=>{document.querySelector('#close-gemini-preview').click();GF.root.dispatchEvent(kind==='wheel'?new WheelEvent('wheel',{bubbles:true,composed:true,deltaY:220}):new Event('touchstart',{bubbles:true,composed:true}));GF.root.scrollTop+=220;return GF.root.scrollTop}",kind)
            h.page.wait_for_timeout(1300)
            assert abs(h.top()-before)<=2,(before,h.top())
            assert h.send()['preview']['outcome']=='user'
        for kind in ['wheel','touch']:
            run('Gemini immediate preview-close '+kind+' keeps manual reading',lambda h,k=kind:close_race(h,k))
        tested_root=args.baseline or gb.ROOT
        report={'mode':'LOCAL Gemini DOM fixtures, mocked Chrome APIs; not a signed-in account','version':json.loads((tested_root/'manifest.json').read_text(encoding='utf-8'))['version'],'baseline':bool(args.baseline),'browser':browser.version,'passed':sum(r['status']=='passed' for r in results),'failed':sum(r['status']=='failed' for r in results),'tests':results}
        path=gb.OUT/('gemini-scroll-baseline-results.json' if args.baseline else 'gemini-scroll-results.json')
        path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print('RESULT',report['passed'],'passed',report['failed'],'failed',flush=True)
        browser.close()
        return int(report['failed']>0)
if __name__=='__main__':raise SystemExit(main())
