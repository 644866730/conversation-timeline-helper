"""Verify the standalone offline demo, including keyboard navigation and a local Markdown export."""

from pathlib import Path
import argparse
import re
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('preview', type=Path, help='Standalone HTML created with tools/package_preview.py')
parser.add_argument('--chromium', type=Path, help='Optional Chromium or Edge executable')
parser.add_argument('--out', type=Path, default=Path('output/preview-check'))
args = parser.parse_args()
source = args.preview.resolve()
out = args.out.resolve()
out.mkdir(parents=True, exist_ok=True)
errs = []


def ok(s):
    print('PASS', s, flush=True)


def fits(p):
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), p.viewport_size


def snap(p, name):
    p.screenshot(path=out / (name + '.png'), animations='disabled')


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=args.chromium)
    ctx = b.new_context(viewport={'width': 1360, 'height': 914}, locale='zh-CN', reduced_motion='reduce')
    p = ctx.new_page()
    p.on('console', lambda msg: errs.append(msg.text[:240]) if msg.type == 'error' else None)
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.route(re.compile('^https?://'), lambda r: (errs.append(r.request.url[:90]), r.abort()))
    p.set_default_timeout(3700)
    expect.set_options(timeout=3600)
    p.goto(source.as_uri())
    h = p.locator('#gpt-timeline-next-root')
    a = lambda s: h.locator('[data-action=' + s + ']')
    panel = h.locator('.panel')
    try:
        expect(h.locator('.marker')).to_have_count(9)
        expect(h.locator('.message-row')).to_have_count(9)
        expect(panel).to_be_visible()
        fits(p)
        snap(p, 'tour')
        ok('real shadow directory and nine sample chat turns')
        p.locator('.tour-controls [data-appearance]').click()
        expect(h).to_have_attribute('data-theme', 'dark')
        snap(p, 'tour-dark')
        p.locator('.tour-controls [data-appearance]').click()
        expect(h).to_have_attribute('data-theme', 'light')
        ok('theme applies to the chat and shadow DOM')
        a('star').nth(3).click()
        expect(a('star').nth(3)).to_have_attribute('aria-pressed', 'true')
        a('filter-stars').click()
        expect(h.locator('.message-row')).to_have_count(1)
        a('filter-stars').click()
        search = h.locator('.search-input')
        search.fill('日落')
        expect(h.locator('.message-row').first).to_be_visible()
        search.press('Enter')
        expect(h.locator('.message-row.is-hit').first).to_be_visible()
        search.fill('')
        expect(h.locator('.message-row')).to_have_count(9)
        a('goto').nth(6).click()
        p.wait_for_function('window.scrollY>100')
        a('return-reading').click()
        ok('star and filter, search, jump, back')
        a('view-assets').click()
        a('assets-table').click()
        expect(a('asset-preview')).to_have_count(1)
        a('asset-preview').click()
        expect(h.locator('.reading-sheet')).to_contain_text('周六上午')
        a('close-sheet').click()
        a('view-messages').click()
        a('pick-mode').click()
        h.locator('.range-field').fill('1,9')
        a('add-range').click()
        a('preview-picked').click()
        expect(h.locator('.reading-sheet')).to_contain_text('周六上午')
        a('close-sheet').click()
        p.once('dialog', lambda dialog: dialog.accept())
        a('pick-mode').click()
        with p.expect_download() as downloading:
            a('export-markdown').click()
        md = Path(downloading.value.path()).read_text('utf-8-sig')
        assert '周六上午' in md and '日落' in md and '湖边过个周末' in md
        ok('asset index, table, range selection, preview, offline Markdown file')
        p.evaluate('scrollTo(0,0)')
        for width in (1360, 1120, 1024, 940, 760, 620, 390, 350, 320):
            p.set_viewport_size(dict(width=width, height=820))
            if width <= 940:
                expect(h.locator('.directory-launcher')).to_have_attribute('aria-expanded', 'false')
            r = p.locator('main').bounding_box()
            assert r['x'] >= 0 and r['x'] + r['width'] <= width + 1, r
            fits(p)
            if width == 390:
                snap(p, 'compact')
            if width in (1360, 390):
                for kind in ('library', 'settings'):
                    p.locator('.tour-controls [data-page=' + kind + ']').click()
                    dlg = p.locator('dialog')
                    expect(dlg).to_be_visible()
                    p.keyboard.press('ArrowRight')
                    expect(dlg.locator('.tour-select [aria-pressed=true]')).to_be_focused()
                    p.keyboard.press('ArrowLeft')
                    expect(dlg.locator('.tour-select [data-page=' + kind + ']')).to_have_attribute('aria-pressed','true')
                    for k in ('library', 'settings', 'popup'):
                        dlg.locator('[data-page=' + k + ']').click()
                        for j in (0, 1):
                            dlg.locator('[data-appearance]').click()
                            p.wait_for_function(
                                "document.getElementById('static-shot').complete&&document.getElementById('static-shot').naturalWidth>0"
                            )
                            assert dlg.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
                    p.keyboard.press('Escape')
                    expect(dlg).to_be_hidden()
                    expect(h.locator('.directory-launcher')).to_be_visible()
                    if width == 390:
                        p.locator('#toggle').click()
                        expect(panel).to_be_visible()
                        h.locator('.directory-launcher').click()
                ok('three screenshots, close, theme switch at ' + str(width))
        p.reload()
        expect(h.locator('.marker')).to_have_count(9)
        p.locator('#toggle').click()
        expect(a('star').nth(3)).to_have_attribute('aria-pressed', 'false')
        assert not errs, errs
        ok('no persisted stars, page errors, CSP or external requests')
    except:
        snap(p, 'error')
        print('ERRORS', errs[:6])
        raise
    finally:
        b.close()
