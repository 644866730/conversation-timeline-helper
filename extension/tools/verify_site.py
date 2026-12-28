"""Audit the local static pages without leaving the local filesystem."""

import argparse
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--chromium', type=Path, help='Optional Chromium or Edge executable')
parser.add_argument('--out', type=Path, default=Path('output/site-check'))
args = parser.parse_args()
base = Path(__file__).resolve().parents[2]
dest = args.out.resolve()
dest.mkdir(parents=True, exist_ok=True)
errors = []
count = 0


def ok(title):
    global count
    count += 1
    print('PASS', title, flush=True)


def fits(p):
    r = p.evaluate(
        """()=>[document.documentElement.scrollWidth,innerWidth,Array.from(document.querySelectorAll('body *')).filter(n=>n.getBoundingClientRect().right>innerWidth+2&&n.getBoundingClientRect().width>0).map(e=>[e.tagName,e.className?.baseVal||e.className,e.getBoundingClientRect().right]).slice(-5)]"""
    )
    assert r[0] <= r[1] + 1, (p.url, r)


def ready(p):
    p.wait_for_function(
        """()=>document.querySelector('.screen img')?.complete && document.querySelector('.screen img').naturalWidth>0"""
    )
    p.evaluate("document.fonts.ready")


def snap(p, name, full=False):
    p.screenshot(path=dest / (name + '.png'), full_page=full, animations='disabled')


def load(p, path):
    p.goto(path.as_uri())
    expect(p.locator('.switch-theme')).to_be_visible()
    p.evaluate('document.fonts.ready')
    for a in p.locator('[href]').evaluate_all('(nodes)=>nodes.map(n=>n.getAttribute("href"))'):
        if a.startswith(('#', 'https:', 'mailto:', 'data:')):
            continue
        assert (path.parent / urlsplit(a).path).exists(), (path, a)


for_file = [base / (k + lang + '.html') for k in ('index', 'support', 'privacy') for lang in ('', '-en')]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=args.chromium)
    ctx = b.new_context(
        viewport={'width': 1420, 'height': 1030},
        locale='zh-CN',
        color_scheme='light',
        reduced_motion='reduce',
    )
    ctx.on('weberror', lambda e: errors.append(str(e.error)))

    def blocked(route):
        errors.append(route.request.url)
        route.abort()

    ctx.route(re.compile('^https?://'), blocked)
    for path in for_file:
        p = ctx.new_page()
        name = path.stem
        load(p, path)
        expect(p.locator('h1')).to_have_count(1)
        product = bool(p.locator('.display').count())
        if product:
            ready(p)
            snap(p, name + '-desktop')
            snap(p, name + '-page', True)
        else:
            snap(p, name + '-desktop')
        for width in (320, 350, 375, 390, 500, 620, 621, 761, 960, 1120, 1420):
            p.set_viewport_size({'width': width, 'height': 850})
            if product:
                ready(p)
            fits(p)
            if width == 390:
                snap(p, name + '-mobile')
        ok(name + ' local links and 11 page widths')
        if product:
            for width in (1320, 390):
                p.set_viewport_size({'width': width, 'height': 920})
                for dark in (True, False):
                    p.locator('.switch-theme').click()
                    expect(p.locator('html')).to_have_attribute(
                        'data-appearance', 'dark' if dark else 'light'
                    )
                    for idx in (0, 1, 2):
                        radio = p.locator('.segments input').nth(idx)
                        p.locator('.segments label').nth(idx).click()
                        expect(radio).to_be_checked()
                        expected = radio.get_attribute('data-compact-alt' if width < 620 else 'data-alt')
                        expect(p.locator('.screen img')).to_have_attribute('alt', expected)
                        ready(p)
                        fits(p)
                        el = p.locator('.screen img')
                        dims = el.evaluate('e=>[e.width,e.height,e.naturalWidth,e.naturalHeight]')
                        assert abs(dims[0] / dims[1] - dims[2] / dims[3]) < 0.01, dims
                        if dark and idx == 0:
                            snap(p, name + '-dark-' + str(width))
                        p.locator('.gallery-tools .zoom').click()
                        expect(p.locator('dialog')).to_be_visible()
                        expect(p.locator('dialog img')).to_have_attribute('alt', expected)
                        p.keyboard.press('ArrowRight')
                        expect(p.locator('.segments input').nth((idx+1)%3)).to_be_checked()
                        p.keyboard.press('ArrowLeft')
                        expect(radio).to_be_checked()
                        expect(p.locator('dialog img')).to_have_attribute('alt', expected)
                        p.keyboard.press('Escape')
                        expect(p.locator('dialog')).to_be_hidden()
                        expect(p.locator('.gallery-tools .zoom')).to_be_focused()
                    p.locator('.segments input').last.focus()
                    p.keyboard.press('ArrowRight')
                    expect(p.locator('.segments input').first).to_be_checked()
                    ok(
                        name
                        + ' gallery, lightbox, focus, arrow keys '
                        + str(width)
                        + ' '
                        + ('dark' if dark else 'light')
                    )
        elif 'support' in name:
            details = p.locator('details')
            for i in range(details.count()):
                d = details.nth(i)
                if not d.evaluate('e=>e.open'):
                    d.locator('summary').click()
                expect(d.locator('.answer')).to_be_visible()
            p.set_viewport_size({'width': 320, 'height': 680})
            fits(p)
            ok(name + ' all ' + str(details.count()) + ' help topics')
        p.emulate_media(color_scheme='dark')
        if not product:
            expect(p.locator('html')).to_have_attribute('data-appearance', 'dark')
        p.close()
    assert not errors, errors[:5]
    ok('no unexpected network request or page exception')
    b.close()
    print('RESULT', count, 'passed')
