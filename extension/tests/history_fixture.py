"""A paginated ChatGPT document and a virtualized SPA for native extension tests."""
import json
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import Error, expect


def router_document(conversation, branch, window, wrong=False, cycle=False, selected="main", overlap=False):
    mapping = {}
    root = "client-created-root"
    if 1 in window or overlap:
        mapping[root] = {"id": root, "parent": None, "message": None}

    def message(key, parent, role, text, **extra):
        msg = {"id": key, "author": {"role": role}, "recipient": "all", "metadata": {},
               "content": {"content_type": "text", "parts": [text]}, **extra}
        mapping[key] = {"id": key, "parent": parent, "message": msg}

    for n in window:
        prompt = f"{branch}-msg-{n}"
        previous = f"{branch}-msg-{n-1}-assistant" if n > 1 and not (overlap and n == window.start) else root
        message(prompt, previous, "user", "Earliest-only question" if n == 1 else f"Archived prompt {n}")
        message(prompt + "-context", prompt, "user", "HIDDEN_CONTEXT", metadata={"is_visually_hidden_from_conversation": True})
        message(prompt + "-reason", prompt + "-context", "assistant", "PRIVATE_THOUGHT", channel="analysis")
        message(prompt + "-tool", prompt + "-reason", "assistant", "TOOL_CALL", recipient="web")
        message(prompt + "-assistant", prompt + "-tool", "assistant", f"Archived reply {n}", channel="final")
        if n == 2:
            mapping[prompt]["message"]["content"] = {"content_type": "multimodal_text", "parts": [
                {"type": "file", "text": "PRIVATE_FILE_DATA"}, {"type": "input_text", "text": "Archived mixed prompt"}]}
            mapping[prompt + "-assistant"]["message"]["content"]["parts"] = [
                {"type": "output_text", "text": "::widget{}\nArchived structured reply"},
                {"type": "reasoning", "text": "PRIVATE_REASONING_PART"}]
        if n == 3:
            answer = mapping[prompt + "-assistant"]
            message(prompt + "-first", answer["parent"], "assistant", "ARCHIVE_START\n\n" + "cd" * 65000 + "\n\nARCHIVE_END", channel="final")
            answer["parent"] = prompt + "-first"
            answer["message"]["content"]["parts"] = ["## ARCHIVE_SECOND_PART"]
            answer["message"]["metadata"]["content_references"] = [{"type":"grouped_webpages","items":[{"url":"https://example.org/archive","title":"Archive reference"}]}]
    if cycle:
        mapping[f"{branch}-msg-{window.start}"]["parent"] = f"{branch}-msg-{window.stop-1}-assistant"
    tip = f"{branch}-msg-{window.stop-1}-assistant"
    message("sibling-prompt", root, "user", "UNSELECTED_BRANCH")
    graph = {"conversation_id": "wrong-owner" if wrong else conversation, "mapping": mapping,
             "current_node": tip if selected == "main" else "sibling-prompt"}
    if overlap:
        graph["page_info"] = {"has_previous_page": True}
    # Turbo Stream interns both property names and values in a shared table. Its
    # asynchronous frames can span multiple script tags, including mid-JSON splits.
    refs, strings = ["loader"], {"loader": 0}

    def encode(value):
        if value is None:
            return -5
        if isinstance(value, str) and value in strings:
            return strings[value]
        index = len(refs)
        refs.append(None)
        if isinstance(value, dict):
            refs[index] = {"_" + str(encode(k)): encode(v) for k, v in value.items()}
        elif isinstance(value, list):
            refs[index] = [encode(v) for v in value]
        else:
            refs[index] = value
            if isinstance(value, str):
                strings[value] = index
        return index

    encode(graph)
    stream = json.dumps(refs[:1]) + "\nP1:" + json.dumps(refs[1:], separators=(",", ":")) + "\n"
    cut = len(stream) // 2
    return "".join("<script>window.__reactRouterContext.streamController.enqueue(" +
                   json.dumps(chunk) + ");</script>" for chunk in [stream[:cut], stream[cut:]])


def run_history(context, name, html, url, host_selector):
    page, reads, held, errors = context.new_page(), [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    html = html.replace("entries:entryList,conversationId", "entries:entryList.slice(-10),conversationId")
    if name == "history-dom":
        html = html.replace("row['__reactFiber$fixture'] = {return:fiber};", "")
        html = html.replace("mount(Math.max(0, mountCount-windowSize));", "mount(23);")
        html = html.replace("chat.scrollTop = bottom();", "chat.scrollTop = 23 * marker;")
    html = html.replace("state: () =>", """appendInPlace() {
      const next=makeEntries(size+1).at(-1);
      next.turn.items.splice(1);
      entryList.push(next); fiber.memoizedProps.entries.push(next);
      turns.dataset.updated="1";
    }, state: () =>""")
    html = html.replace("turn.items[2];", "turn.items[2] || {messageId:'', content:''};")

    def reply(route):
        u = urlsplit(route.request.url)
        if route.request.url == url:
            return route.fulfill(content_type="text/html", body=html)
        if u.path == "/favicon.ico":
            return route.abort()
        query = parse_qs(u.query)
        assert u.scheme == "https" and u.netloc == "chatgpt.com" and u.path.startswith("/c/")
        assert set(query) == {"messageId"} and route.request.method == "GET"
        assert route.request.resource_type == "fetch"
        anchor = query["messageId"][0]
        reads.append((u.path, anchor))
        if name == "history-reconnect" and len(reads) == 1:
            return route.fulfill(status=503, body="offline")
        conversation = u.path.rsplit("/", 1)[-1]
        if name == "history-stale" and conversation == "thread-fixture":
            held.append(route)
            return None
        branch = "new-chat" if conversation == "another-chat" else "edit" if anchor.startswith("edit-") else "main"
        if name == "history-overlap":
            window = range(1, 22) if anchor == "main-msg-21" else range(21, 41)
        elif name == "history-pages":
            window = range(1, 21) if anchor == "main-msg-20-assistant" else range(21, 41)
        elif name == "history-partial":
            if anchor == "main-msg-20-assistant":
                return route.fulfill(status=503, body="temporarily unavailable")
            window = range(21, 41)
        else:
            window = range(1, 10 if branch == "new-chat" else 41)
        return route.fulfill(content_type="text/html", body=router_document(
            conversation, branch, window, wrong=name == "history-owner",
            cycle=name == "history-cycle", selected="sibling" if name == "history-edit" else "main",
            overlap=name == "history-overlap" and window.start > 1))

    page.route("**/*", reply)
    try:
        page.goto(url)
        host = page.locator(host_selector)
        markers = host.locator('.marker[data-role="user"]')
        line = host.locator('.history-line')
        state = page.evaluate("fixture.state()")
        if name == "history-stale":
            expect(markers).to_have_count(10)
            page.wait_for_timeout(200)
            assert held
            page.evaluate("fixture.moveRoute()")
            expect(markers).to_have_count(0)
            page.evaluate("fixture.finishRoute()")
            expect(markers).to_have_count(9)
            expect(line).to_have_attribute("data-state", "complete")
            for route in held:
                try:
                    route.fulfill(content_type="text/html", body=router_document("thread-fixture", "main", range(1, 41)))
                except Error:
                    pass  # Chromium may already have canceled the previous chat request.
            expect(markers.first).to_have_attribute("data-key", "message:new-chat-msg-1:user")
            expect(markers).to_have_count(9)
        elif name in ("history-partial", "history-owner", "history-cycle"):
            expect(line).to_have_attribute("data-state", "partial", timeout=6000)
            expect(markers).to_have_count(20 if name == "history-partial" else 10)
            assert page.evaluate("fixture.state().top") == state["initial"]
        elif name == "history-reconnect":
            expect(line).to_have_attribute("data-state", "partial")
            expect(markers).to_have_count(10)
            page.evaluate("window.dispatchEvent(new Event('online'))")
            expect(line).to_have_attribute("data-state", "complete")
            expect(markers).to_have_count(40)
            assert page.evaluate("fixture.state().top") == state["initial"]
        else:
            expect(line).to_have_attribute("data-state", "complete", timeout=8000)
            expect(markers).to_have_count(40)
            keys = markers.evaluate_all("(nodes) => nodes.map(n=>n.dataset.key)")
            assert keys == [f"message:main-msg-{n}:user" for n in range(1, 41)], keys
            steady = page.evaluate("fixture.state()")
            assert steady["mounted"] == 5 and steady["top"] == state["initial"] and not steady["scrolls"], steady
            if name == "history-overlap":
                assert len(reads) == 2 and reads[-1][1] == "main-msg-21", reads
            elif name == "history-pages":
                assert len(reads) == 2 and reads[-1][1] == "main-msg-20-assistant", reads
                host.locator('.directory-launcher').click()
                host.locator('select').select_option('all')
                expect(host.locator('.marker')).to_have_count(80)
                search = host.locator('.search-input')
                for word, count in [("Earliest-only", 1), ("PRIVATE_THOUGHT", 0), ("HIDDEN_CONTEXT", 0),
                                    ("UNSELECTED_BRANCH", 0), ("TOOL_CALL", 0)]:
                    search.fill(word)
                    expect(host.locator('.message-row')).to_have_count(count)
                with page.expect_download() as pending:
                    host.locator('[data-action=export-markdown]').click()
                text = Path(pending.value.path()).read_text(encoding="utf-8")
                assert 'Archived mixed prompt' in text and 'Archived structured reply' in text
                assert 'ARCHIVE_START\n\n' + 'cd' * 65000 + '\n\nARCHIVE_END\n\n## ARCHIVE_SECOND_PART' in text
                assert '[Archive reference](<https://example.org/archive>)' in text
                assert all(value not in text for value in ['PRIVATE_FILE_DATA', 'PRIVATE_REASONING_PART', 'UNSELECTED_BRANCH', '::widget{}'])
            elif name == "history-live":
                previous = len(reads)
                page.evaluate("fixture.appendInPlace()")
                expect(markers).to_have_count(41, timeout=6000)
                expect(markers.last).to_have_attribute("data-key", "message:main-msg-41:user")
                assert len(reads) == previous and page.evaluate("fixture.state().top") == state["initial"]
            elif name == "history-edit":
                page.evaluate("fixture.changeBranch()")
                expect(markers.first).to_have_attribute("data-key", "message:edit-msg-1:user")
                expect(markers.last).to_have_attribute("data-key", "message:edit-msg-40:user")
                expect(markers).to_have_count(40)
        assert not errors, errors
    finally:
        page.close()
