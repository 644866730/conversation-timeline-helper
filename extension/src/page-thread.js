/* Read the active ChatGPT transcript model before its rows mount in the viewport. */
(function () {
  'use strict';
  if (window.top !== window) return;
  const BUS = 'gtn-chat-thread-v1';
  const SCROLL = '.thread-scroll-container';
  const TURN = '[data-turn-key], [data-testid^="conversation-turn-"], [data-turn="user"]';
  const MESSAGES = '[data-message-id], [data-chatgpt-search-message-ids], [data-chatgpt-selection-message-id]';
  const LOCAL_CHAT = /^local-chatgpt:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
  const MAX_ROWS = 20000;
  let lastSnapshot, lastRoute, revision = 0;
  globalThis.__GTNextPageThread?.destroy();

  const value = (object, key) => object && Object.getOwnPropertyDescriptor(object, key)?.value;
  const reader = globalThis.GTNextPublicContent.create(value);
  const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 256 && !/\s/.test(id);
  const ids = items => [...new Set(items.filter(validId))].slice(0, 32);
  function ancestors(head) {
    const path = [], visited = new Set();
    for (let fiber = head; fiber && path.length < 640 && !visited.has(fiber); fiber = value(fiber, 'return')) {
      visited.add(fiber);
      path.push(fiber);
    }
    return path;
  }
  function committedPath(node) {
    const property = Object.getOwnPropertyNames(node).find(key => key.startsWith('__reactFiber$'));
    if (!property) return [];
    const head = value(node, property), alternate = value(head, 'alternate');
    const props = value(node, property.replace('Fiber', 'Props'));
    const current = props && value(alternate, 'memoizedProps') === props && value(head, 'memoizedProps') !== props
      ? alternate : head;
    const path = ancestors(current), top = path.at(-1);
    const root = value(value(top, 'stateNode'), 'current');
    return root && top !== root ? ancestors(value(current, 'alternate')) : path;
  }
  function mountedIds(nodes) {
    const mounted = new Set();
    for (const node of nodes) {
      mounted.add(node.getAttribute('data-turn-key'));
      for (const message of [node, ...node.querySelectorAll(MESSAGES)]) {
        const values = [message.getAttribute('data-message-id'), message.getAttribute('data-chatgpt-selection-message-id'),
          ...(message.getAttribute('data-chatgpt-search-message-ids') || '').split(/\s+/)];
        for (const id of values) if (validId(id)) mounted.add(id);
      }
    }
    mounted.delete(null);
    return mounted;
  }
  function displayed(node) {
    if (node.closest('[hidden], [inert], [aria-hidden="true"], [role="dialog"]')) return false;
    // During sidebar navigation the site retains the old main under display:none.
    // A display:contents turn has no box of its own, so check its painted ancestor.
    while (node && getComputedStyle(node).display === 'contents') node = node.parentElement;
    return !!node?.checkVisibility({checkVisibilityCSS:true, contentVisibilityAuto:false});
  }
  function transcript(conversationId) {
    const roots = [...document.querySelectorAll(SCROLL), ...document.querySelectorAll('main, [role="main"]')];
    for (const root of roots) {
      if (!displayed(root)) continue;
      const turns = [...root.querySelectorAll(TURN)].filter(displayed);
      if (!turns.length) continue;
      const seeds = [...new Set([turns.at(-1), turns[0], turns[Math.floor(turns.length / 2)]])];
      const witnesses = mountedIds(seeds);
      for (const node of seeds) {
        let virtualRows;
        for (const fiber of committedPath(node).slice(0, 64)) {
          const props = value(fiber, 'memoizedProps');
          const owner = value(props, 'conversationId');
          if (owner === conversationId) {
            const entries = value(props, 'entries');
            if (isTranscript(entries, conversationId, witnesses, true)) return entries;
          } else if (typeof owner === 'string' && LOCAL_CHAT.test(owner) &&
              value(props, 'scrollStateConversationId') === conversationId) {
            // In a newly created chat the same committed component binds a
            // local UUID to the server route. Never infer this from a URL
            // change, a matching prompt or two unrelated ancestors.
            const entries = value(props, 'entries');
            if (isTranscript(entries, owner, witnesses, false)) return entries;
          }
          const rows = value(props, 'rows');
          if (!virtualRows && typeof value(props, 'getRowKey') === 'function' && isTranscript(rows, conversationId, witnesses, false)) {
            virtualRows = rows;
          }
        }
        if (virtualRows) return virtualRows;
      }
    }
    return null;
  }
  function isTranscript(rows, conversationId, witnesses, owned) {
    if (!Array.isArray(rows) || !rows.length || rows.length > MAX_ROWS) return false;
    let matched = false;
    for (let i = 0; i < rows.length; i++) {
      const row = value(rows, i), turn = value(row, 'turn');
      if (!Array.isArray(value(turn, 'items'))) continue;
      const id = value(row, 'conversationId');
      if (id !== conversationId && (id != null || !owned)) return false;
      const messageIds = value(turn, 'messageIds');
      matched ||= witnesses.has(value(row, 'turnKey')) || witnesses.has(value(row, 'id')) || witnesses.has(value(turn, 'firstServerMessageId')) ||
        (Array.isArray(messageIds) && messageIds.slice(0, 128).some(id => witnesses.has(id)));
    }
    return matched;
  }
  // Some final answers are an indexed content reference until their row is
  // rendered. Use only the matching answer's plain Markdown representation.
  // Never interpret the renderer program, constants or unrelated references.
  function answerBody(entry, refs) {
    const raw = value(entry,'content'), text = reader.body(raw,true);
    if (text || typeof raw !== 'string' || !Array.isArray(refs) ||
        !['final_answer','final'].includes(value(entry,'phase'))) return text;
    const match = /^\s*::chatgpt-content-reference\{index="(\d{1,6})"\s+source_message_id="([\w-]{1,256})"\}\s*$/.exec(raw);
    if (!match || (match[2] !== value(entry,'messageId') && match[2] !== value(entry,'latestMessageId'))) return '';
    const ref = value(refs,Number(match[1]));
    if (value(ref,'type') !== 'dil' || value(ref,'source_message_id') !== match[2] ||
        value(ref,'source_message_status') !== 'finished_successfully') return '';
    const model = value(ref,'model_dil_v2'), markdown = value(model,'fallbackMarkdown');
    if (typeof markdown !== 'string' || value(model,'fallbackMarkdownVersion') !== 1) return '';
    return reader.citations(reader.body(markdown,true),value(ref,'source_content_references'));
  }
  function project(rows) {
    const messages = [];
    function append(role, turnKey, messageIds, text, parts) {
      if (!messageIds.length && !validId(turnKey)) return;
      messages.push({role, turnKey, ids: messageIds, text, parts});
    }
    for (let i = 0; i < rows.length; i++) {
      const row = value(rows, i), turn = value(row, 'turn'), entries = value(turn, 'items');
      if (!Array.isArray(entries)) continue;
      // The virtual list uses the row's turnKey, which can differ from the
      // first server-side event when a new conversation is still mounted.
      const turnKey = [value(row, 'turnKey'), value(turn, 'firstServerMessageId'), value(row, 'id')].find(validId);
      const replies = [];
      for (let n = 0; n < entries.length; n++) {
        const entry = value(entries, n), type = value(entry, 'type');
        if (type === 'user-message' && !value(entry, 'isToolOutput')) {
          const prompt = reader.body(value(entry, 'initialEditMessage'), false);
          append('user', turnKey, ids([value(entry, 'serverMessageId'), value(entry, 'messageId')]),
            prompt.trim() ? prompt : reader.body(value(entry, 'message'), false));
        } else if (type === 'assistant-message') {
          const phase = value(entry, 'phase');
          const channel = value(entry,'channel'), recipient = value(entry,'recipient');
          if ((phase && phase !== 'final_answer' && phase !== 'final') || (channel && channel !== 'final') ||
              (recipient && recipient !== 'all') || value(entry,'isToolOutput') || value(entry,'isVisuallyHiddenFromConversation')) continue;
          const sourceIds = value(entry, 'sourceMessageIds');
          const partIds = ids([value(entry, 'messageId'), value(entry, 'latestMessageId'), ...(Array.isArray(sourceIds) ? sourceIds.slice(0, 32) : [])]);
          const meta = value(entry,'metadata');
          const refs = value(entry,'contentReferences') || value(meta,'content_references') || value(meta,'citations');
          const text = answerBody(entry,refs);
          replies.push({ids:partIds, text:reader.citations(text,refs)});
        }
      }
      if (replies.length) append('assistant', turnKey, ids(replies.flatMap(part => part.ids)),
        replies.length === 1 ? replies[0].text : '', replies.length > 1 ? replies : undefined);
    }
    return messages;
  }
  function receive(event) {
    if (event.source !== window || event.origin !== location.origin) return;
    const request = event.data, route = location.pathname.replace(/\/$/, '');
    const conversationId = /(?:^|\/)c\/([^/]+)$/.exec(route)?.[1];
    const now = Date.now();
    if (!conversationId || request?.bus !== BUS || request.type !== 'read' || request.route !== route ||
        !/^[a-f0-9]{24,64}$/.test(request.id) || !Number.isFinite(request.deadline) ||
        request.deadline < now || request.deadline > now + 3000 ||
        !document.getElementById('gpt-timeline-next-root')) return;
    try {
      const rows = transcript(conversationId);
      if (!rows) return;
      const messages = project(rows);
      if (!messages.length) return;
      const lastMessages = lastSnapshot?.deref();
      if (lastRoute === route && request.revision === revision && lastMessages?.length === messages.length &&
          messages.every((m, i) => {
            const old = lastMessages[i];
            return old.role === m.role && old.turnKey === m.turnKey && old.text === m.text &&
              old.parts?.length === m.parts?.length && (!m.parts || m.parts.every((part,n) =>
                part.text === old.parts[n].text && part.ids.join(' ') === old.parts[n].ids.join(' '))) &&
              old.ids.length === m.ids.length && m.ids.every((id, n) => old.ids[n] === id);
          })) return;
      lastSnapshot = new WeakRef(messages);
      lastRoute = route;
      window.postMessage({bus: BUS, type: 'snapshot', id: request.id, route, revision: ++revision, messages}, location.origin);
    } catch { /* An unsupported transcript leaves the DOM index available. */ }
  }
  window.addEventListener('message', receive);
  globalThis.__GTNextPageThread = {destroy() { window.removeEventListener('message', receive); }};
})();
