"""Manual scroll ownership regressions: local Chromium, real wheel/key input, mock Chrome APIs.

New v1.8.3 checks intentionally exercise input inside the extension shadow root
and a site's capture-phase input router, which the prior tests did not cover.
"""
from __future__ import annotations
import argparse,json,time,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import navigation_browser_test as nb

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'tests/results'

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--chromium',required=True)
    ap.add_argument('--baseline',type=Path)
    ap.add_argument('--match',default='')
    args=ap.parse_args()
    if args.baseline:
        previous_read=nb.read
        nb.read=lambda name:(args.baseline/name).read_text(encoding='utf-8') if name.startswith('src/') else previous_read(name)
    results=[]
    runtime_version=None
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox'])
        context=browser.new_context(viewport={'width':1400,'height':900},reduced_motion='no-preference',locale='zh-CN')
        expect.set_options(timeout=4000)
        def run(name,fn):
            nonlocal runtime_version
            if args.match and args.match not in name:return
            h=None;started=time.perf_counter()
            try:
                h=nb.Harness(context)
                runtime_version=h.status()['version']
                h.page.evaluate('NF.all()');h.scan()
                h.ev("GTNTest.send('GTN_OPEN')")
                # DOM prototypes differ across MAIN/ISOLATED worlds. Count
                # extension writes in its actual isolated execution world;
                # a MAIN-only Element.prototype wrapper would miss them.
                h.ev("globalThis.__ownershipScrolls=[];globalThis.__ownershipScrollTo=Element.prototype.scrollTo;Element.prototype.scrollTo=function(...args){if(this.id==='chat-scroll')__ownershipScrolls.push({at:performance.now(),top:this.scrollTop,target:args[0]?.top});return __ownershipScrollTo.apply(this,args)}")
                fn(h);h.close();result={'name':name,'status':'passed'}
                print('PASS',name,flush=True)
            except Exception as exc:
                traceback.print_exc();result={'name':name,'status':'failed','error':str(exc)}
                print('FAIL',name,str(exc),flush=True)
                if h and not h.page.is_closed():h.page.close()
            result['seconds']=round(time.perf_counter()-started,3);results.append(result)
        def start(h):
            # The target is mounted. New navigation may already have handed
            # ownership back; v1.8.2 keeps its 360ms alignment loop active.
            h.click(38)
            assert h.status()['navigation']['stage'] in ['locating','success'],h.status()['navigation']
        def stable_after(h,gesture,expect_cancel=True):
            gesture(h)
            # Streaming/layout changes above the target are ordinary website
            # behavior. Once the user starts browsing, the old click must not
            # realign the page to compensate for this later size change.
            h.page.evaluate("setTimeout(()=>{NF.main.style.paddingTop='135px'},160)")
            # Wheel dispatch is asynchronous with respect to the compositor.
            h.page.wait_for_timeout(70)
            stage=h.status()['navigation']['stage']
            before=h.page.evaluate('NF.root.scrollTop');calls=h.ev('__ownershipScrolls.length')
            h.page.wait_for_timeout(900)
            after=h.page.evaluate('NF.root.scrollTop')
            if expect_cancel:assert stage in ['cancelled','success'],{'stage':stage,'before':before,'after':after,'writesAfterInput':h.ev('__ownershipScrolls.length')-calls}
            assert abs(before-after)<=2,{'before':before,'after':after,'stage':h.status()['navigation']}
            assert h.ev('__ownershipScrolls.length')==calls,'Old navigation wrote another scroll after user input'
        def panel_wheel(h):
            start(h)
            box=h.ui.locator('.message-list').bounding_box()
            assert box
            stable_after(h,lambda h:(h.page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2),h.page.mouse.wheel(0,160)))
        run('Real wheel inside outline cancels the older chat alignment',panel_wheel)
        def panel_pointer(h):
            start(h)
            box=h.ui.locator('.search-input').bounding_box();assert box
            stable_after(h,lambda h:h.page.mouse.click(box['x']+50,box['y']+10))
        run('Focusing outline search by pointer relinquishes the older jump',panel_pointer)
        def panel_key(h):
            start(h)
            # Focus is still a timeline marker. PageDown is not another jump.
            stable_after(h,lambda h:h.page.keyboard.press('PageDown'))
        run('Reading PageDown inside shadow UI cancels the older jump',panel_key)
        def window_router(h):
            # Real sites may consume wheel during window capture; the extension
            # must already have received it, before it disappears at document.
            h.ev("globalThis.__ownershipEvents=[];globalThis.__stopWheel=e=>{if(e.composedPath().includes(document.getElementById('gpt-timeline-next-root')))return;e.preventDefault();e.stopPropagation();const root=document.querySelector('#chat-scroll'),before=root.scrollTop;root.scrollTop+=e.deltaY;__ownershipEvents.push({trusted:e.isTrusted,before,after:root.scrollTop,delta:e.deltaY});};window.addEventListener('wheel',__stopWheel,{capture:true,passive:false})")
            start(h)
            try:stable_after(h,lambda h:(h.page.mouse.move(650,350),h.page.mouse.wheel(0,200)))
            finally:
                events=h.ev('__ownershipEvents')
                assert events and events[0]['trusted'] and events[0]['after']>events[0]['before'],events
                # A real wheel can be undone before the first observation in
                # stable_after. Compare with the viewport immediately after
                # the website's input handler applied the wheel delta.
                actual=h.page.evaluate('NF.root.scrollTop')
                assert abs(actual-events[0]['after'])<=2,{'wheel':events[0],'afterWait':actual}
        run('Window capture routing cannot hide real wheel from ownership cancellation',window_router)
        def bubble_router(h):
            h.page.evaluate("NF.root.addEventListener('wheel',e=>e.stopPropagation(),{passive:true})")
            start(h)
            stable_after(h,lambda h:(h.page.mouse.move(650,350),h.page.mouse.wheel(0,180)))
        run('Root bubble stopPropagation does not revive completed alignment',bubble_router)
        def no_manual(h):
            h.click(38);h.verified(38)
            before=h.page.evaluate('NF.root.scrollTop');calls=h.ev('__ownershipScrolls.length')
            h.scan();h.page.wait_for_timeout(300)
            assert abs(h.page.evaluate('NF.root.scrollTop')-before)<=2
            assert h.ev('__ownershipScrolls.length')==calls
        run('Read-only rescan after a successful jump makes zero scroll writes',no_manual)
        def browse_after_toast(h):
            h.click(38);h.verified(38)
            expect(h.ui.locator('.toast')).to_contain_text('已定位到提问')
            settled=h.page.evaluate('NF.root.scrollTop')
            writes=h.ev('__ownershipScrolls.length')
            h.page.mouse.move(650,350)
            for delta in (220,180):
                h.page.mouse.wheel(0,delta)
                h.page.wait_for_function('(top)=>NF.root.scrollTop>=top',arg=settled+delta-2)
                settled=h.page.evaluate('NF.root.scrollTop')
            # A later streaming-style layout change must not make the old
            # clicked node active again. The fixture disables scroll anchoring.
            h.page.evaluate("setTimeout(()=>{NF.main.style.paddingTop='135px'},160)")
            h.page.wait_for_timeout(1100)
            final=h.page.evaluate('NF.root.scrollTop')
            assert abs(final-settled)<=2,{'afterWheel':settled,'afterWait':final}
            assert h.ev('__ownershipScrolls.length')==writes,'Successful jump wrote a new scroll after real wheel input'
        run('Two real wheel moves following the success notice remain settled',browse_after_toast)
        def start_nearby(h):
            h.page.evaluate("""() => {
                const target=document.querySelector('[data-message-id="m-38"]'), root=NF.root;
                root.scrollTo({top:root.scrollTop+target.getBoundingClientRect().top-root.getBoundingClientRect().top-410,behavior:'instant'});
            }""")
            h.scan()
            h.click(38)
        def nearby_glides(h):
            start_nearby(h)
            h.verified(38)
            writes=h.ev('__ownershipScrolls.map(x=>x.target)')
            assert len(writes) >= 3 and writes == sorted(writes),writes
        run('Nearby ChatGPT jump moves smoothly in one direction',nearby_glides)
        def nearby_reduced_motion(h):
            h.page.emulate_media(reduced_motion='reduce')
            start_nearby(h)
            h.verified(38)
            assert h.ev('__ownershipScrolls.length') == 1,h.ev('__ownershipScrolls')
        run('Reduced motion keeps a nearby jump to a single write',nearby_reduced_motion)
        def css_smooth(h):
            h.page.evaluate("NF.root.style.scrollBehavior='smooth'")
            start_nearby(h)
            h.page.wait_for_timeout(35)
            assert h.status()['navigation']['stage']=='locating',h.status()['navigation']
            stable_after(h,lambda h:(h.page.mouse.move(650,350),h.page.mouse.wheel(0,240)))
        run('Real wheel cancels an in-flight short transition even with CSS smooth',css_smooth)
        def inertial_scroll(h):
            start(h)
            # A continued browser/OS scroll gesture need not deliver a fresh
            # wheel/touchstart event for every scroll-position update.
            h.page.evaluate('NF.root.scrollTop+=230')
            before=h.page.evaluate('NF.root.scrollTop')
            h.page.wait_for_timeout(900)
            after=h.page.evaluate('NF.root.scrollTop')
            assert abs(after-before)<=2,{'before':before,'after':after,'navigation':h.status()['navigation']}
        run('Continued inertial or external scrolling never restarts old alignment',inertial_scroll)
        report={'mode':'LOCAL Chromium fixtures; real browser wheel/key input; mocked Chrome APIs; not a logged-in site','version':runtime_version,'baseline':bool(args.baseline),'browser':browser.version,'passed':sum(t['status']=='passed' for t in results),'failed':sum(t['status']=='failed' for t in results),'tests':results}
        OUT.mkdir(exist_ok=True)
        (OUT/('ownership-baseline-results.json' if args.baseline else 'ownership-results.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
        print('RESULT',report['passed'],'passed',report['failed'],'failed',flush=True)
        browser.close()
        return int(report['failed']>0)
if __name__=='__main__':raise SystemExit(main())
