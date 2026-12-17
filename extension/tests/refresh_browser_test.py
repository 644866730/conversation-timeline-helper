"""Refresh regressions using the installed extension and an offline ChatGPT page."""

import argparse
from pathlib import Path
import tempfile

from playwright.sync_api import expect, sync_playwright

EXTENSION = Path(__file__).resolve().parents[1]
URL = "https://chatgpt.com/c/refresh-pending"
HOST = "#gpt-timeline-next-root"

HTML = """<!doctype html>
<meta charset="utf-8">
<style>
html,body{height:100%;margin:0;overflow:hidden}
.thread-scroll-container{height:100vh;overflow:auto;overflow-anchor:none}
#turns{margin:0 auto;width:70%}
.message{box-sizing:border-box;min-height:200px;padding:16px}
form{position:fixed;top:calc(100vh - 72px);height:72px;width:100%;background:white}
button[class~="group/scroll-to-bottom"]{position:fixed;bottom:78px;left:48%}
button[aria-hidden="true"]{visibility:hidden}
#thinking{padding:12px;background:#eee}
</style>
<main>
  <div class="thread-scroll-container">
    <div id="turns"></div>
    <button type="button" class="group/scroll-to-bottom" aria-hidden="true">Jump to latest</button>
    <form><textarea id="prompt-textarea"></textarea></form>
  </div>
</main>
<script>
const scenario = '__SCENARIO__';
const reload = performance.getEntriesByType('navigation')[0].type === 'reload';
const root = document.querySelector('.thread-scroll-container');
const turns = document.getElementById('turns');
const composer = document.querySelector('form');
const tail = root.querySelector('button');
const end = () => root.scrollHeight - root.clientHeight;
let clicks = 0;
function addTurn(last = false) {
  const turn = document.createElement('div');
  turn.className = 'message';
  turn.dataset.turnKey = 'turn-' + (turns.children.length + 1);
  turn.innerHTML = last ? '<div data-content-search-unit-key="latest:assistant">Latest answer</div>' :
    '<div data-content-search-unit-key="previous:user">Earlier prompt</div>';
  if (last) turn.id = 'latest';
  turns.append(turn);
  return turn;
}
function showThinking(padding = true) {
  const active = document.createElement('div');
  if (scenario !== 'unindexed-status') active.dataset.turnKey = 'active';
  active.style.minHeight = padding ? '1750px' : '220px';
  active.innerHTML = scenario === 'stop-only' ? '<div id="thinking">Thinking</div>' :
    '<div id="thinking" role="status" aria-busy="true">Thinking</div>';
  turns.append(active);
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.dataset.testid = 'stop-button';
  stop.textContent = 'Stop';
  composer.append(stop);
  return active;
}
function finish() {
  turns.lastElementChild.remove();
  composer.querySelector('button').remove();
  for (let i = 0; i < 5; i++) addTurn();
  addTurn(true);
}
if (scenario !== 'pending-only' || !reload) {
  for (let i = 0; i < (scenario === 'long' ? 600 : 8); i++) addTurn();
}
if (reload && ['pending-only', 'unindexed-status', 'pending-update', 'stop-only', 'manual', 'route'].includes(scenario)) {
  showThinking(['pending-only', 'unindexed-status'].includes(scenario));
}
if (reload && scenario === 'late-mount') setTimeout(() => addTurn(true), 3400);
if (reload && scenario === 'empty-reply') {
  turns.lastElementChild.insertAdjacentHTML('beforeend', '<div data-response-body></div>');
  setTimeout(() => addTurn(true), 6500);
}
if (reload && scenario === 'pending-update') setTimeout(finish, 5700);
if (reload && scenario === 'stop-only') setTimeout(finish, 6400);
if (reload && scenario === 'older-status') {
  turns.firstElementChild.insertAdjacentHTML('beforeend', '<div role="status" aria-busy="true">Loading old image</div>');
  addTurn(true);
}
if (reload && ['native-handoff', 'long', 'partial-busy'].includes(scenario)) {
  tail.setAttribute('aria-hidden', 'false');
  if (scenario === 'partial-busy') showThinking();
  tail.addEventListener('click', () => {
    clicks++;
    if (scenario === 'partial-busy') composer.querySelector('button').remove();
    addTurn(true);
    root.scrollTop = end();
    tail.setAttribute('aria-hidden', 'true');
  });
}
root.scrollTop = scenario === 'long' ? 0 : end();
if (reload && scenario === 'pending-update') root.scrollTop = 0;
if (reload && ['pending-only', 'unindexed-status'].includes(scenario)) {
  root.addEventListener('scroll', () => tail.setAttribute('aria-hidden', String(Math.abs(root.scrollTop - end()) <= 2)));
}
window.fixture = {
  addTurn, finish,
  metrics(id) {
    const node = document.getElementById(id), box = node?.getBoundingClientRect();
    const top = root.getBoundingClientRect().top, bottom = composer.getBoundingClientRect().top;
    const status = document.querySelector('#gpt-timeline-next-root')?.dataset;
    return {top:root.scrollTop, end:end(), clicks, node:!!node,
      visible:!!box && box.bottom > top + 4 && box.top < bottom - 4,
      stage:status?.refreshStage, reason:status?.refreshReason};
  }
};
</script>
"""


def wait_visible(page, name, timeout=4500):
    page.wait_for_function("id => fixture.metrics(id).visible", arg=name, timeout=timeout)


def check(context, scenario):
    page = context.new_page()
    try:
        page.route("**/*", lambda route: route.fulfill(
            content_type="text/html", body=HTML.replace("__SCENARIO__", scenario)
        ) if route.request.url == URL else route.abort())
        page.goto(URL)
        page.reload()
        host = page.locator(HOST)
        expect(host).to_be_attached()
        if scenario in {"late-mount", "empty-reply", "native-handoff", "long", "partial-busy",
                        "pending-update", "stop-only", "older-status"}:
            if scenario in {"pending-update", "stop-only"}:
                wait_visible(page, "thinking")
                expect(host).to_have_attribute("data-refresh-reason", "generation-active")
                if scenario == "stop-only":
                    page.wait_for_timeout(5150)
                    assert page.evaluate("fixture.metrics('thinking').stage") == "checking"
            wait_visible(page, "latest", timeout=8000)
            state = page.evaluate("fixture.metrics('latest')")
            assert abs(state["end"] - state["top"]) <= 2, state
            if scenario in {"native-handoff", "long", "partial-busy"}:
                assert state["clicks"] == 1, state
            if scenario == "older-status":
                expect(host).to_have_attribute("data-refresh-stage", "done", timeout=6800)
        else:
            wait_visible(page, "thinking")
            if scenario in {"pending-only", "unindexed-status"}:
                page.wait_for_timeout(1000)
                state = page.evaluate("fixture.metrics('thinking')")
                assert state["visible"] and state["stage"] == "checking", state
                assert state["end"] - state["top"] > 500, state
            else:
                if scenario == "manual":
                    original = page.evaluate("fixture.metrics('thinking').top")
                    page.mouse.move(450, 380)
                    page.mouse.wheel(0, -360)
                    expect(host).to_have_attribute("data-refresh-reason", "manual-input")
                    # A single wheel operation can deliver several scroll events.
                    # Measure the reading point after the full gesture has landed.
                    page.wait_for_function("y => Math.abs(fixture.metrics('thinking').top - y + 360) <= 1", arg=original)
                else:
                    page.evaluate("history.pushState({}, '', '/c/another-chat'); document.querySelector('.thread-scroll-container').scrollTop = 100")
                    expect(host).to_have_attribute("data-refresh-reason", "conversation-changed")
                selected = page.evaluate("fixture.metrics('thinking').top")
                page.evaluate("fixture.finish()")
                page.wait_for_timeout(650)
                state = page.evaluate("fixture.metrics('latest')")
                assert state["top"] == selected and not state["visible"], state
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", type=Path)
    parser.add_argument("--extension", type=Path, default=EXTENSION)
    parser.add_argument("--match")
    args = parser.parse_args()
    cases = ["late-mount", "empty-reply", "native-handoff", "long", "partial-busy", "pending-only", "unindexed-status",
             "pending-update", "stop-only", "older-status", "manual", "route"]
    cases = [case for case in cases if not args.match or args.match in case]
    passed = 0
    with tempfile.TemporaryDirectory(prefix="timeline-refresh-") as profile, sync_playwright() as p:
        context = p.chromium.launch_persistent_context(
            profile, executable_path=args.chromium, headless=True,
            args=[f"--disable-extensions-except={args.extension}", f"--load-extension={args.extension}"],
            viewport={"width": 1280, "height": 900},
        )
        try:
            for case in cases:
                try:
                    check(context, case)
                    passed += 1
                    print(f"PASS {case}", flush=True)
                except Exception as error:
                    print(f"FAIL {case}: {error}", flush=True)
        finally:
            context.close()
    print(f"{passed}/{len(cases)} passed")
    return 0 if cases and passed == len(cases) else 1


if __name__ == "__main__":
    raise SystemExit(main())
