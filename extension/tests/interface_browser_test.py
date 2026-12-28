"""Exercise the shipped UI in a temporary Chromium profile and the three file demos.

Use --out to keep real screenshots, optionally with --scale 2 for Retina displays.
All conversations and bookmarks are invented and served locally.
"""

from pathlib import Path
import argparse
import re
import tempfile

from playwright.sync_api import sync_playwright, expect
from workspace_browser_test import HOST, SITES, launch, store, ok, checks, assert_fits
from interface_fixture import TEXT, conversation

ROOT = Path(__file__).resolve().parents[1]
DESKTOP = {'width': 1200, 'height': 824}


def shot(target, output, name):
    if output:
        target.screenshot(path=output / (name + '.png'), animations='disabled')


def fits(element):
    expect(element).to_be_visible()
    size = element.evaluate('el=>[el.clientWidth,el.scrollWidth]')
    assert size[1] <= size[0] + 1, (element, size)


def prepare(worker, language, theme):
    store(worker, {'gtn:setting:language': language, 'gtn:setting:theme': theme})
    worker.evaluate(
        """async samples=>{
        const C=GTNextCore;
        const old=Object.keys(await chrome.storage.local.get(null)).filter(k=>C.isStarKey(k));
        if (old.length) await chrome.storage.local.remove(old);
        const records={};
        samples.forEach(([title,tags,excerpt],i)=>{
            const url=i%2?'https://gemini.google.com/app/weekend-'+i:'https://chatgpt.com/c/weekend-'+i;
            const key=C.starKey(C.scopeFromURL(url),'message:post-'+i);
            records[key]={version:2,savedAt:Date.UTC(2026,8,19-i,12),details:{title,tags,excerpt,url,pinned:i===0}};
        });
        await chrome.storage.local.set(records);
    }""",
        TEXT[language]['bookmarks'],
    )


def directory_details(page, ui, action, output):
    rows = ui.locator('.message-row')
    expect(ui.locator('.row-number')).to_have_text([str(i) for i in range(1, 10)])
    expect(rows.nth(1).locator('.message-link')).to_have_attribute('aria-description', '#3')
    assert rows.last.evaluate('el=>el.getBoundingClientRect().bottom<=el.parentElement.getBoundingClientRect().bottom+1')
    expect(ui.locator('.footnote')).to_be_hidden()
    expect(action('return-reading')).to_be_hidden()
    ok('nine complete single-role rows, original ordinal accessible, no idle footnote or inactive return')
    search = ui.locator('.search-input')
    search.press('ArrowUp')
    expect(rows.last.locator('.message-link')).to_be_focused()
    page.keyboard.press('Home')
    expect(rows.first.locator('.message-link')).to_be_focused()
    action('filter-stars').click()
    expect(ui.locator('.row-number')).to_have_text(['提问 2', '提问 4'])
    search.fill('not-in-this-offline-chat')
    expect(rows).to_have_count(0)
    action('reset-filters').click()
    expect(search).to_be_focused()
    expect(search).to_have_value('')
    expect(action('filter-stars')).to_have_attribute('aria-pressed','false')
    expect(ui.locator('.scope-select')).to_have_value('user')
    expect(rows).to_have_count(9)
    ok('ArrowUp, Home and one-click recovery from an empty mixed search preserve the saved timeline scope')
    search.fill('日落')
    expect(ui.locator('.search-wrap .hit-count')).to_be_visible()
    expect(action('prev-hit')).to_have_attribute('aria-keyshortcuts','Shift+Enter')
    expect(action('next-hit')).to_have_attribute('aria-keyshortcuts','Enter')
    expect(ui.locator('.reading-extra')).to_be_hidden()
    fits(ui.locator('.search-wrap'))
    shot(ui.locator('.panel'), output, 'detail-search')
    action('clear-search').click()
    expect(search).to_be_focused()
    action('pick-mode').click()
    expect(action('preview-picked')).to_have_count(0)
    action('pick-round').nth(1).check()
    action('replies-only').check()
    expect(action('replies-only')).to_be_focused()
    action('pick-mode').click()
    expect(action('preview-picked')).to_contain_text('1 轮')
    action('clear-picks').click()
    expect(action('pick-mode')).to_be_focused()
    expect(action('preview-picked')).to_have_count(0)
    action('pick-mode').click()
    action('pick-round').first.check()
    expect(action('replies-only')).not_to_be_checked()
    action('clear-picks').click()
    expect(ui.locator('.range-field')).to_be_focused()
    action('pick-mode').click()
    ok('inline match navigation, focus after clear, and resetting a finished selection including its replies-only flag')
    action('view-assets').click()
    expect(action('assets-table')).to_have_attribute('aria-pressed','true')
    expect(action('assets-code')).to_have_count(0)
    field = ui.locator('.asset-search')
    field.fill('xyz-long-term')
    action('clear-asset-search').click()
    expect(field).to_be_focused()
    expect(action('asset-go')).to_have_count(1)
    field.fill('xyz-long-term')
    field.press('Escape')
    expect(field).to_have_value('')
    expect(action('asset-go')).to_have_count(1)
    field.press('ArrowDown')
    expect(action('asset-go')).to_be_focused()
    action('view-messages').click()
    ok('content opens on a populated type, hides empty types and recovers from empty searches with the keyboard')
    action('pick-mode').click()
    picks = action('pick-round')
    picks.nth(1).click()
    picks.nth(5).click(modifiers=['Shift'])
    expect(action('preview-picked')).to_contain_text('5 轮')
    assert [i+1 for i,c in enumerate(picks.all()) if c.is_checked()] == [2,3,4,5,6]
    picks.nth(3).click(modifiers=['Shift'])
    assert [i+1 for i,c in enumerate(picks.all()) if c.is_checked()] == [2,3]
    action('clear-picks').click()
    action('filter-stars').click()
    picks.first.click()
    picks.last.click(modifiers=['Shift'])
    action('filter-stars').click()
    assert [i+1 for i,c in enumerate(picks.all()) if c.is_checked()] == [2,4]
    action('clear-picks').click()
    action('pick-mode').click()
    ok('Shift-click adds and removes ranges of visible rounds without including hidden turns')


def library_details(page, output):
    field = page.locator('#query')
    cards = page.locator('#cards article')
    expect(page.locator('.summary')).to_be_hidden()
    assert not re.search(r'· [a-f0-9]{6}',page.locator('#cards').inner_text())
    for action in ('scope','copy','edit','delete'):
        expect(cards.first.locator('[data-action='+action+']')).to_have_accessible_name(re.compile(r'.+'))
    page.locator('[data-action=category-chatgpt]').click()
    expect(cards).to_have_count(2)
    page.keyboard.press('/')
    expect(field).to_be_focused()
    field.fill('骑行')
    expect(page.locator('#cards mark').first).to_have_text('骑行')
    shot(page,output,'detail-library-search')
    field.fill('.*[]{}$^')
    expect(cards).to_have_count(0)
    field.press('Escape')
    expect(field).to_have_value('')
    expect(cards).to_have_count(2)
    expect(page.locator('[data-action=category-chatgpt]')).to_have_attribute('aria-pressed','true')
    page.locator('#reset').click()
    expect(cards).to_have_count(4)
    ok('bookmark search highlights literal terms, ignores punctuation as syntax and clears without losing the category')
    scope = cards.first.locator('[data-action=scope]')
    scope.click()
    expect(cards).to_have_count(1)
    expect(scope).to_be_focused()
    scope.click()
    expect(cards).to_have_count(4)
    edit = cards.first.locator('[data-action=edit]')
    edit.click()
    page.locator('#edit-title').fill('可撤销的草稿')
    page.keyboard.press('/')
    expect(page.locator('#edit-title')).to_be_focused()
    page.keyboard.press('Escape')
    expect(edit).to_be_focused()
    expect(cards.first).to_contain_text(TEXT['zh-CN']['bookmarks'][0][0])
    ok('same-conversation toggling and cancelling a draft restore focus without changing a bookmark')


def gallery(ctx, worker, base, language, theme, output):
    prepare(worker, language, theme)
    prefix = ('zh' if language == 'zh-CN' else 'en') + '-' + theme + '-'
    p = ctx.new_page()
    p.set_viewport_size(DESKTOP)
    url = SITES['chatgpt']
    p.route(
        url, lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=conversation(language, theme))
    )
    p.goto(url)
    h = p.locator(HOST)
    expect(h).to_have_attribute('data-theme', theme)
    launcher = h.locator('.directory-launcher')
    expect(launcher).to_have_accessible_name(re.compile(r'.+'))
    expect(launcher).to_have_css('width', '44px')
    expect(h.locator('.marker')).to_have_count(9)
    expect(h.locator('.chatgpt-timeline-bar')).to_have_css('width', '24px')
    launcher.click()
    expect(launcher).to_have_attribute('aria-expanded', 'true')
    expect(h.locator('.message-row')).to_have_count(9)
    expect(h.locator('.message-row').first).to_contain_text(TEXT[language]['questions'][0])
    panel = h.locator('.panel')
    fits(panel)
    action = lambda name: h.locator('[data-action="' + name + '"]')
    for index in (1, 3):
        action('star').nth(index).click()
        expect(action('star').nth(index)).to_have_attribute('aria-pressed', 'true')
    p.mouse.move(2, 2)
    p.evaluate('document.activeElement?.blur()')
    p.evaluate('document.fonts.ready')
    expect(h.locator('.toast')).to_be_hidden()
    summary = h.locator('.filter-summary').bounding_box()
    select = h.locator('.scope-select').bounding_box()
    assert abs(summary['y'] - select['y']) < 6, (summary, select)
    shot(p, output, prefix + 'directory')
    shot(panel, output, prefix + 'panel')
    if prefix == 'zh-light-':
        directory_details(p, h, action, output)
    expect(h.locator('.reading-modes button[aria-pressed=true]')).to_have_count(1)
    for name in ('assets', 'notes', 'messages'):
        action('view-' + name).click()
        expect(action('view-' + name)).to_have_attribute('aria-pressed', 'true')
        fits(panel)
    # Native radio semantics must survive the custom segmented control.
    md = h.locator('input[value=Markdown]')
    md.focus()
    p.keyboard.press('ArrowRight')
    expect(h.locator('input[value=PDF]')).to_be_checked()
    p.keyboard.press('ArrowLeft')
    expect(md).to_be_checked()
    p.keyboard.press('Escape')
    expect(panel).to_be_hidden()
    expect(launcher).to_be_focused()
    ok(prefix + 'launcher, rail, directory, modes, keyboard export selection and focus restoration')
    # A background extension tab keeps the synthetic chat active for the same
    # chrome.tabs.query / sendMessage path that runs inside the action popup.
    with ctx.expect_page() as tab:
        worker.evaluate("url=>chrome.tabs.create({url,active:false})", base + '/popup/popup.html')
    popup = tab.value
    popup.set_viewport_size({'width': 400, 'height': 488})
    expect(popup.locator('.status-card')).to_have_attribute('data-connection', 'connected')
    expect(popup.locator('#total-count')).to_have_text('18')
    expect(popup.locator('#open-directory')).to_be_enabled()
    assert_fits(popup)
    fits(popup.locator('main'))
    shot(popup, output, prefix + 'popup')
    expect(popup.locator('#status-detail')).to_be_hidden()
    expect(popup.locator('#saved-state')).to_be_empty()
    expect(popup.locator('#rescan-main')).to_have_accessible_name(re.compile(r'.+'))
    if prefix == 'zh-light-':
        popup.locator('#rescan-main').click()
        expect(popup.locator('#notice')).to_have_text('已重新识别')
        popup.locator('#dismiss-notice').click()
        expect(popup.locator('.notice')).to_be_hidden()
        popup.locator('#showPreview').uncheck()
        expect(popup.locator('#saved-state')).to_have_text('已保存')
        popup.locator('#showPreview').check()
        expect(popup.locator('#saved-state')).to_be_empty(timeout=4000)
        expect(popup.locator('#showPreview')).to_be_checked()
        ok('rescan feedback can be dismissed, and successful automatic saves leave no idle hint')
    popup.close()
    ok(prefix + '400px popup communicates with the active conversation using the native extension API')
    p.close()

    # The two quick stars have been verified above. Display only the four
    # organised samples so the gallery stays independent of the current date.
    prepare(worker, language, theme)
    lib = ctx.new_page()
    lib.set_viewport_size(DESKTOP)
    lib.goto(base + '/popup/library.html')
    expect(lib.locator('html')).to_have_attribute('lang', language)
    expect(lib.locator('#cards article')).to_have_count(4)
    expect(lib.locator('#cards article').first).to_contain_text(TEXT[language]['bookmarks'][0][0])
    assert_fits(lib)
    shot(lib, output, prefix + 'library')
    if prefix == 'zh-light-':
        library_details(lib, output)
    lib.locator('#query').fill(TEXT[language]['bookmarks'][1][1][1])
    expect(lib.locator('#cards article')).to_have_count(1)
    lib.locator('#query').fill('')
    lib.set_viewport_size({'width': 350, 'height': 688})
    for node in ('#import', '#export'):
        expect(lib.locator(node)).to_have_accessible_name(re.compile(r'.+'))
    assert_fits(lib)
    shot(lib, output, prefix + 'library-mobile')
    lib.close()
    ok(prefix + 'library search, pinned record and compact import/export labels')

    options = ctx.new_page()
    options.set_viewport_size(DESKTOP)
    options.goto(base + '/popup/options.html')
    expect(options.locator('.status-card')).to_have_attribute('data-connection', 'offline')
    links = options.locator('.site-shortcuts a')
    expect(links).to_have_count(2)
    for idx, href in enumerate(['https://chatgpt.com/', 'https://gemini.google.com/app']):
        expect(links.nth(idx)).to_be_visible()
        expect(links.nth(idx)).to_have_attribute('href', href)
        expect(links.nth(idx)).to_have_attribute('rel', 'noopener noreferrer')
    assert_fits(options)
    if language == 'zh-CN' and theme == 'light':
        # The extension polls the active tab every second. Stable status must
        # not trigger a screen reader announcement on every refresh.
        changes = options.locator('.status-card').evaluate(
            """node=>new Promise(resolve=>{
            let count=0;
            const observer=new MutationObserver(records=>count+=records.length);
            observer.observe(node,{subtree:true,characterData:true,childList:true});
            setTimeout(()=>{observer.disconnect();resolve(count)},1300);
        })"""
        )
        assert changes == 0, changes
        ok('stable settings status does not rewrite the live region during polling')
    shot(options, output, prefix + 'settings')
    options.locator('#tab-general').focus()
    options.keyboard.press('ArrowRight')
    expect(options.locator('#tab-advanced')).to_be_focused()
    expect(options.locator('#advanced')).to_be_visible()
    for width in (320, 390, 760, 880, 881, 1024):
        options.set_viewport_size({'width': width, 'height': 680})
        assert_fits(options)
        fits(options.locator('#advanced'))
        options.locator('#tab-general').click()
        fits(options.locator('#general'))
        options.locator('#tab-advanced').click()
    options.close()
    ok(prefix + 'disconnected settings links, tab keys and both sides of responsive breakpoints')


def local_pages(ctx, base, output):
    p = ctx.new_page()
    for file in ('index', 'gemini', 'navigation'):
        p.set_viewport_size(DESKTOP)
        p.goto((ROOT / 'demo' / (file + '.html')).as_uri())
        h = p.locator(HOST)
        expect(h.locator('.marker').first).to_be_visible()
        h.locator('.directory-launcher').click()
        expect(h.locator('.message-row').first).to_be_visible()
        for name in ('assets', 'messages'):
            h.locator('[data-action=view-' + name + ']').click()
            expect(h.locator('[data-action=view-' + name + ']')).to_have_attribute('aria-pressed', 'true')
        search = h.locator('.search-input')
        search.fill('no-such-term-in-offline-demo')
        expect(h.locator('.message-row')).to_have_count(0)
        search.fill('')
        expect(h.locator('.message-row').first).to_be_visible()
        shot(p, output, 'demo-' + file)
        p.set_viewport_size({'width': 350, 'height': 680})
        fits(h.locator('.panel'))
        assert_fits(p)
        ok(file + ' offline demo loads local scripts, filters, clears and fits a narrow viewport')
    for name, url in [('install', (ROOT / '安装说明.html').as_uri()), ('privacy', base + '/privacy.html')]:
        p.goto(url)
        for theme in ('light', 'dark'):
            p.emulate_media(color_scheme=theme)
            expect(p.locator('html')).to_have_css('color-scheme', theme)
            expect(p.locator('h1')).to_be_visible()
            assert p.locator('header img').evaluate('el=>el.naturalWidth') > 0
            assert_fits(p)
        ok(name + ' light and dark 350px, local icon and text reflow')
    p.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium', type=Path)
    parser.add_argument('--extension', type=Path, default=ROOT)
    parser.add_argument('--out', type=Path)
    parser.add_argument('--scale', type=float, default=1)
    args = parser.parse_args()
    if args.out:
        args.out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temp, sync_playwright() as pw:
        ctx, w, errors, unexpected = launch(
            pw, Path(temp) / 'profile', args.extension.resolve(), args.chromium, scale=args.scale
        )
        try:
            base = w.url.split('/src/')[0]
            print('BROWSER', ctx.browser.version, flush=True)
            for lang in TEXT:
                for theme in ('light', 'dark'):
                    gallery(ctx, w, base, lang, theme, args.out)
            local_pages(ctx, base, args.out)
            assert not errors and not unexpected, (errors, unexpected[:4])
            ok('no uncaught exceptions or external page requests during the UI tour')
            print('RESULT', len(checks), 'passed', flush=True)
        except Exception:
            if args.out and ctx.pages:
                shot(ctx.pages[-1], args.out, 'interface-error')
            print('UNCAUGHT', errors, unexpected[:4])
            raise
        finally:
            ctx.close()


if __name__ == '__main__':
    main()
