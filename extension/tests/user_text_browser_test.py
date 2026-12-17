"""User prompts with quotes/files: LOCAL DOM fixtures, not a live account.

Run with the same Playwright dependency as the existing browser suites:
python tests/user_text_browser_test.py [--chromium /path/to/chrome]
"""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium')
    args = parser.parse_args()
    results = []
    with sync_playwright() as playwright:
        options = {'headless': True}
        if args.chromium:
            options['executable_path'] = args.chromium
        browser = playwright.chromium.launch(**options)
        for platform in ['chatgpt', 'gemini']:
            page = browser.new_page()
            page.set_content('<!doctype html><style>main,chat-window,user-query{display:block}</style><main></main>')
            for name in ['src/core.js', 'src/adapter.js', 'tests/user-text-fixture.js']:
                source = (ROOT / name).read_text(encoding='utf-8')
                if name == 'src/adapter.js':
                    source = '((location)=>{\n' + source + '\n})({href:' + json.dumps('https://' + ('chatgpt.com/c/fixture' if platform == 'chatgpt' else 'gemini.google.com/app/fixture')) + '});'
                page.add_script_tag(content=source)
            results.extend(page.evaluate('(platform)=>GTNUserTextFixtures.run(platform)', platform))
            page.close()
        browser.close()
    for row in results:
        print(row['status'].upper(), row['platform'], row['name'], row.get('error', ''))
    failed = sum(row['status'] == 'failed' for row in results)
    output = ROOT / 'tests/results/user-text-browser-results.json'
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps({'mode': 'LOCAL DOM fixtures', 'passed': len(results) - failed,
                                  'failed': failed, 'tests': results}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return int(failed > 0)


if __name__ == '__main__':
    raise SystemExit(main())
