"""Check ChatGPT transcript indexing through the native Chromium extension."""

import argparse
from pathlib import Path
import tempfile
from urllib.parse import urlsplit, parse_qs

from playwright.sync_api import expect, sync_playwright
from history_fixture import run_history

SOURCE = Path(__file__).resolve().parents[1]
URL = "https://chatgpt.com/c/thread-fixture"
HOST = "#gpt-timeline-next-root"

HTML = """<!doctype html><meta charset="utf-8">
<style>
html,body{margin:0;height:100%;overflow:hidden}
.thread-scroll-container{height:100vh;overflow:auto;overflow-anchor:none}
#turns{margin:0 auto;width:70%}
.turn{height:260px;box-sizing:border-box;padding:12px}
</style>
<main><div class="thread-scroll-container">
  <div id="turns"></div>
  <button class="group/scroll-to-bottom" type="button" aria-hidden="true" style="display:none"></button>
</div></main>
<script>
const chat = document.querySelector('.thread-scroll-container');
const turns = document.getElementById('turns');
const pathId = () => location.pathname.split('/').at(-1);
const marker = 260, size = 40, windowSize = 5;
const reload = performance.getEntriesByType('navigation')[0].type === 'reload';
let suffix = 'main', entryList, fiber, mountCount = size, loading = false;
const scrolls = [];
function makeEntries(count, rootId = pathId(), branch = suffix) {
  return Array.from({length: count}, (_,i) => {
    const id = branch + '-msg-' + (i+1);
    const reply = id + '-assistant';
    const items = [
      {type:'user-message', messageId:id, serverMessageId:id, initialEditMessage:i===0 ? 'HIDDEN_FIRST_PROMPT' : 'Prompt ' + branch + ' ' + (i+1), message:'selected context should stay out'},
      {type:'reasoning-disclosure', content:'PRIVATE_REASONING_SENTINEL'},
      {type:'assistant-message', messageId:reply, content:'Answer ' + (i+1), phase:'final_answer'},
    ];
    if (i===1) {
      items[0].initialEditMessage = '';
      items[0].message = {content_type:'multimodal_text',parts:[
        {type:'file',text:'ATTACHMENT_NOT_A_PROMPT'}, {type:'input_text',text:'Mixed second prompt'}]};
      items[2].content = [{type:'output_text',text:'::widget{}\\nStructured model reply'},
        {type:'reasoning',text:'NON_PUBLIC_PART'}];
    }
    if (i===3) {
      items[2].content='MODEL_START\\n\\n'+'ab'.repeat(65000)+'\\n\\nMODEL_END';
      items.push({type:'assistant-message',messageId:reply+'-b',phase:'final_answer',content:'## MODEL_SECOND_PART'});
      items.at(-1).contentReferences=[{type:'grouped_webpages',items:[{title:'Model reference',url:'https://example.org/model'}]}];
    }
    Object.defineProperty(items[0], 'attachments', {get() {throw new Error('Unrelated data was read')}});
    return {id:'row-' + id, conversationId:rootId, isMostRecentTurn:i===count-1,
      turn:{firstServerMessageId:id,messageIds:[id,reply],items}};
  });
}
function mount(start) {
  turns.replaceChildren();
  turns.style.paddingTop = marker * start + 'px';
  const end = Math.min(start + windowSize, mountCount);
  turns.style.paddingBottom = marker * (mountCount - end) + 10 + 'px';
  for (let i=start;i<end;i++) {
    const {turn} = entryList[i], user = turn.items[0], answer = turn.items[2];
    const row = document.createElement('article');
    row.className = 'turn';
    row.dataset.turnKey = user.messageId;
    row['__reactFiber$fixture'] = {return:fiber};
    const prompt = document.createElement('p'), response = document.createElement('p');
    prompt.dataset.messageAuthorRole = 'user'; prompt.dataset.messageId = user.messageId;
    response.dataset.messageAuthorRole = 'assistant'; response.dataset.messageId = answer.messageId;
    prompt.textContent = user.initialEditMessage; response.textContent = answer.content;
    row.append(prompt,response);
    turns.append(row);
  }
}
function update(count, branch, rootId = pathId()) {
  suffix = branch;
  entryList = makeEntries(count, rootId);
  fiber = {memoizedProps:{entries:entryList,conversationId:rootId}};
  mountCount = count;
}
const bottom = () => chat.scrollHeight - chat.clientHeight;
function mountViewport() {
  mount(Math.max(0, Math.min(mountCount - windowSize, Math.floor(chat.scrollTop / marker))));
}
update(size, suffix);
if (reload) {
  mountCount = size - 8;
  loading = true;
}
mount(Math.max(0, mountCount-windowSize));
chat.scrollTop = bottom();
const initial = chat.scrollTop;
chat.addEventListener('scroll', () => {
  if (scrolls.at(-1) !== chat.scrollTop) scrolls.push(chat.scrollTop);
  if (!loading) mountViewport();
});
if (reload) setTimeout(() => {
  loading = false;
  mountCount = size;
  mountViewport();
}, 6200);
window.fixture = {
  state: () => ({initial, top:chat.scrollTop, bottom:bottom(), mounted:turns.children.length,
    rows:[...turns.children].map(x=>x.dataset.turnKey), scrolls:scrolls.filter(x=>x!==initial)}),
  changeBranch() { update(size, 'edit'); mountViewport(); },
  finishLongReply() {entryList[3].turn.items[2].content += ' JUST-FINISHED';},
  moveRoute() { history.pushState({},'', '/c/another-chat'); },
  finishRoute() { update(9, 'new-chat'); mountViewport(); },
  append() { update(size+1, suffix); mountViewport(); },
  wrongOwner() { update(size, 'ignored', 'another-conversation'); mountViewport(); }
};
</script>
"""


def run(context, name):
    page = context.new_page()
    failures = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    requests = []

    def reply(route):
        if route.request.url == URL:
            route.fulfill(content_type="text/html", body=HTML)
        elif urlsplit(route.request.url).netloc == "chatgpt.com" and set(parse_qs(urlsplit(route.request.url).query)) == {"messageId"}:
            route.fulfill(status=503, content_type="text/plain", body="Offline fixture")
        else:
            requests.append(route.request.url)
            route.abort()

    page.route("**/*", reply)
    try:
        page.goto(URL)
        host = page.locator(HOST)
        markers = host.locator('.marker[data-role="user"]')
        expect(markers).to_have_count(40, timeout=6000)
        expect(markers.first).to_have_attribute("data-key", "message:main-msg-1:user")
        expect(markers.last).to_have_attribute("data-key", "message:main-msg-40:user")
        state = page.evaluate("fixture.state()")
        assert state["mounted"] == 5 and state["top"] == state["initial"] and not state["scrolls"], state
        if name == "index":
            host.locator('.directory-launcher').click()
            search = host.locator('.search-input')
            search.fill('HIDDEN_FIRST_PROMPT')
            expect(host.locator('.message-row')).to_have_count(1)
            search.fill('selected context should stay out')
            expect(host.locator('.message-row')).to_have_count(0)
            # A temporary search scope cannot change the persistent rail preference.
            host.locator('select').select_option('all')
            expect(host.locator('.marker')).to_have_count(40)
            search.fill('')
            host.locator('select').select_option('all')
            expect(host.locator('.marker')).to_have_count(80)
            search.fill('PRIVATE_REASONING_SENTINEL')
            expect(host.locator('.message-row')).to_have_count(0)
            host.locator('select').select_option('user')
            expect(host.locator('.marker')).to_have_count(80)
            search.fill('')
            host.locator('select').select_option('user')
            expect(host.locator('.marker')).to_have_count(40)
            with page.expect_download() as pending:
                host.locator('[data-action=export-markdown]').click()
            text = Path(pending.value.path()).read_text(encoding="utf-8")
            assert 'Mixed second prompt' in text and 'Structured model reply' in text
            assert 'MODEL_START\n\n'+'ab'*65000+'\n\nMODEL_END\n\n## MODEL_SECOND_PART' in text
            assert '[Model reference](<https://example.org/model>)' in text
            assert '## 回复 40' in text and '## 提问 40' in text
            assert all(value not in text for value in ['NON_PUBLIC_PART','ATTACHMENT_NOT_A_PROMPT','PRIVATE_REASONING_SENTINEL','::widget{}'])
            assert page.evaluate("fixture.state()") == state
            with page.expect_download() as pending:
                page.evaluate("""() => {fixture.finishLongReply(); document.querySelector('#gpt-timeline-next-root')
                  .shadowRoot.querySelector('[data-action=export-markdown]').click();}""")
            assert 'MODEL_END JUST-FINISHED' in Path(pending.value.path()).read_text(encoding="utf-8")
        elif name == "refresh":
            page.reload()
            expect(markers).to_have_count(40)
            expect(host).to_have_attribute('data-refresh-reason', 'latest-not-mounted')
            expect(markers.last).not_to_have_attribute('aria-current', 'true')
            page.wait_for_function("""() => {
                const s=fixture.state();
                return s.rows.includes('main-msg-40') && Math.abs(s.top - s.bottom) <= 2;
            }""", timeout=13500)
            expect(host.locator('.marker').last).to_have_attribute('aria-current','true')
        elif name == "branch":
            host.locator('.directory-launcher').click()
            with page.expect_download() as pending:
                page.evaluate("""() => {fixture.changeBranch(); document.querySelector('#gpt-timeline-next-root')
                  .shadowRoot.querySelector('[data-action=export-markdown]').click();}""")
            text = Path(pending.value.path()).read_text(encoding="utf-8")
            assert 'Prompt edit 30' in text and 'Prompt main 30' not in text
            expect(markers.first).to_have_attribute("data-key", "message:edit-msg-1:user")
            expect(markers.last).to_have_attribute("data-key", "message:edit-msg-40:user")
            expect(markers).to_have_count(40)
            assert page.evaluate("fixture.state().top") == state["top"]
        elif name == "route":
            page.evaluate("fixture.moveRoute()")
            expect(markers).to_have_count(0, timeout=3000)
            page.evaluate("fixture.finishRoute()")
            expect(markers).to_have_count(9)
            expect(markers.first).to_have_attribute("data-key", "message:new-chat-msg-1:user")
            expect(markers.last).to_have_attribute("data-key", "message:new-chat-msg-9:user")
        elif name == "append":
            page.evaluate("fixture.append()")
            expect(markers).to_have_count(41)
            expect(markers.last).to_have_attribute("data-key", "message:main-msg-41:user")
            assert page.evaluate("fixture.state().top") == state["top"]
        elif name == "jump":
            host.locator('.directory-launcher').click()
            host.locator('.search-input').fill('Prompt main 3')
            host.locator('.message-link[data-key="message:main-msg-3:user"]').click()
            expect(host.locator('.toast-node')).to_contain_text("提问 3", timeout=23000)
            assert "main-msg-3" in page.evaluate("fixture.state().rows")
        assert all(url.endswith('/favicon.ico') for url in requests), requests
        assert not failures, failures
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", type=Path)
    parser.add_argument("--extension", type=Path, default=SOURCE)
    parser.add_argument("--match")
    args = parser.parse_args()
    cases = [name for name in ["index", "refresh", "branch", "route", "append", "jump", "history-pages",
             "history-dom", "history-stale", "history-edit", "history-partial", "history-owner", "history-cycle",
             "history-live", "history-reconnect", "history-overlap"] if not args.match or args.match in name]
    if not cases:
        return 1
    passed = 0
    with tempfile.TemporaryDirectory(prefix="timeline-thread-") as profile, sync_playwright() as p:
        context = p.chromium.launch_persistent_context(
            profile, executable_path=args.chromium, headless=True, viewport={"width":1280,"height":900}, locale="zh-CN",
            args=[f"--disable-extensions-except={args.extension}",f"--load-extension={args.extension}"],
        )
        try:
            for name in cases:
                try:
                    if name.startswith("history-"):
                        run_history(context, name, HTML, URL, HOST)
                    else:
                        run(context, name)
                    passed += 1
                    print(f"PASS {name}", flush=True)
                except Exception as error:
                    print(f"FAIL {name}: {error}", flush=True)
        finally:
            context.close()
    print(f"{passed}/{len(cases)} passed")
    return int(passed != len(cases))


if __name__ == "__main__":
    raise SystemExit(main())
