#!/usr/bin/env python3
"""Build a clean MV3 upload, test an unpacked copy and record results.

Run with Python 3.10+, Playwright, pypdf, OpenSSL and Node.js 18+.
The browser scripts use synthetic conversations and temporary profiles.
See docs/RELEASE_2.1.1.md for examples and the scope of each suite.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

from package_store import build

ROOT = Path(__file__).resolve().parents[1]
NATIVE = ('workspace_browser', 'reading_browser', 'export_browser', 'thread_browser', 'refresh_browser', 'interface_browser')


def run(name: str, arguments: list, source: Path, output: Path) -> dict:
    log = output / f'{name}.log'
    start = time.monotonic()
    env = dict(os.environ, PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1', NO_COLOR='1')
    env.pop('FORCE_COLOR', None)
    with log.open('wb') as stream:
        result = subprocess.run(arguments, cwd=source, env=env, stdout=stream, stderr=subprocess.STDOUT)
    content = log.read_text(encoding='utf-8', errors='replace')
    if name == 'unit':
        counts = dict(re.findall(r'(?m)^[#ℹ]\s+(tests|pass|fail|skipped|todo|cancelled) (\d+)\s*$', content))
        passed = int(counts.get('pass', 0))
        complete = passed == int(counts.get('tests', -1))
    else:
        passed = len(re.findall(r'(?m)^PASS(?:ED)? ', content))
        complete = not re.search(r'(?m)^FAIL(?:ED)? ', content)
    success = result.returncode == 0 and passed > 0 and complete
    duration = round(time.monotonic() - start, 1)
    print(f'{"OK" if success else "FAIL"}  {name}  {passed} passed  {duration}s  {log.name}', flush=True)
    return dict(name=name, ok=success, passed=passed, code=result.returncode, seconds=duration)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium', type=Path, help='Full Chromium or Edge executable for native MV3 tests')
    parser.add_argument('--page-browser', type=Path, help='Optional second executable for page-only tests')
    parser.add_argument('--previous', type=Path, help='Unpacked 1.12.1, 1.16.0, 2.0.0, 2.1.0 or 2.1.1 runtime for the migration check')
    parser.add_argument('--pdf-python', type=Path, default=Path(sys.executable), help='Python with pypdf')
    parser.add_argument('--out', type=Path, help='New results directory (must not already exist)')
    args = parser.parse_args()
    if not shutil.which('node') or not shutil.which('openssl'):
        parser.error('Node.js and OpenSSL must be on PATH.')
    if not args.chromium:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            args.chromium = Path(pw.chromium.executable_path)
    for exe in (args.chromium, args.page_browser, args.pdf_python):
        if exe and not exe.is_file():
            parser.error(f'Executable not found: {exe}')
    if args.previous and not (args.previous / 'manifest.json').is_file():
        parser.error('--previous should point to an unpacked extension with manifest.json.')
    output = (args.out or ROOT / 'output' / time.strftime('verify-%Y%m%d-%H%M%S')).resolve()
    if output.exists():
        parser.error(f'Choose a new results directory: {output}')
    # Keep historical baselines intact. Some older scripts write to tests/results.
    with tempfile.TemporaryDirectory(prefix='ct-verify-', ignore_cleanup_errors=True) as temp:
        scratch = Path(temp)
        source = scratch / 'extension'
        shutil.copytree(ROOT, source, ignore=shutil.ignore_patterns(
            'output', '.git', '.venv', 'venv', 'node_modules', 'results', '__pycache__',
            '*.zip', '*.crx', '*.key', '*.pem', '*.pyc'))
        output.mkdir(parents=True, exist_ok=False)
        store = output / 'store.zip'
        package = build(source, store)
        runtime = scratch / 'runtime'
        with zipfile.ZipFile(store) as archive:
            archive.extractall(runtime)
        print(f'Version {package["version"]}  {package["sha256"]}\n{output}', flush=True)
        tests = sorted(path.relative_to(source) for path in (source / 'tests').glob('*.test.cjs'))
        results = [run('unit', ['node', '--test', *tests], source, output)]
        suites = {path.name.removesuffix('_test.py') for path in (source / 'tests').glob('*_test.py')}
        for name in (*NATIVE, *sorted(suites.difference(NATIVE))):
            browser = args.chromium if name in NATIVE else args.page_browser or args.chromium
            command = [sys.executable, '-u', f'tests/{name}_test.py', '--chromium', browser.resolve()]
            if name in NATIVE:
                command.extend(['--extension', runtime])
            if name == 'workspace_browser' and args.previous:
                command.extend(['--previous', args.previous.resolve()])
            if name in ('reading_browser', 'workspace_browser', 'interface_browser'):
                command.extend(['--out', output / name])
            if name == 'export_browser':
                command.extend(['--output-dir', output / 'pdf', '--pdf-python', args.pdf_python.resolve()])
            results.append(run(name, command, source, output))
        passed = sum(s['passed'] for s in results)
        success = all(s['ok'] for s in results)
        previous = json.loads((args.previous / 'manifest.json').read_text('utf-8'))['version'] if args.previous else None
        summary = dict(version=package['version'], sha256=package['sha256'], previous=previous,
                       ok=success, passed=passed, suites=results)
        (output / 'summary.json').write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
        print(f'{"OK" if success else "FAILED"}: {passed} checks passed. See {output / "summary.json"}')
        return 0 if success else 1


if __name__ == '__main__':
    raise SystemExit(main())
