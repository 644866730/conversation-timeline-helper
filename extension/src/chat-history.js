/* Read the current ChatGPT conversation document without mounting it or moving the viewport. */
(function (root) {
  'use strict';
  const MAX_BYTES = 32 * 1024 * 1024, MAX_NODES = 50000, MAX_TEXT = 120000;
  const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,256}$/.test(value);
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

  function messageURL(href, anchor) {
    const url = new URL(href);
    if (url.protocol !== 'https:' || !['chatgpt.com', 'chat.openai.com'].includes(url.hostname) ||
        url.port || url.username || url.password || url.searchParams.get('temporary-chat') === 'true' ||
        !/^\/(?:g\/(?:[\w-]|%[\dA-Fa-f]{2})+\/)?c\/[\w-]+\/?$/.test(url.pathname) ||
        /%2f|%5c/i.test(url.pathname) || !validId(anchor)) return null;
    url.search = ''; url.hash = '';
    url.searchParams.set('messageId', anchor);
    return url;
  }

  // Read only the router's JSON string argument. The returned HTML never enters a DOM.
  function references(html) {
    const chunks = [], marker = 'window.__reactRouterContext.streamController.enqueue(';
    for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
      const body = script[1].trim();
      if (!body.startsWith(marker)) continue;
      const end = body.lastIndexOf(')');
      if (end < marker.length || !/^;?$/.test(body.slice(end + 1).trim())) continue;
      try {
        const chunk = JSON.parse(body.slice(marker.length, end));
        if (typeof chunk !== 'string') break;
        chunks.push(chunk);
      } catch { break; }
    }
    const refs = [];
    for (const line of chunks.join('').split('\n')) {
      if (!line.trim()) continue;
      let frame;
      try { frame = JSON.parse(line.replace(/^[A-Z]\d+:/, '')); } catch { break; }
      if (!Array.isArray(frame)) continue;
      if (refs.length + frame.length > 2000000) throw new Error('History reference limit');
      for (const entry of frame) refs.push(entry);
    }
    return refs;
  }

  function readPage(html, conversation, anchor, includeTail = false) {
    const refs = references(html), keys = new Map();
    for (let i = 0; i < refs.length; i++) if (typeof refs[i] === 'string' && !keys.has(refs[i])) keys.set(refs[i], '_' + i);
    const ref = (obj, name) => obj?.[keys.get(name)];
    const field = (obj, name) => refs[ref(obj, name)];
    const resolve = (obj, name) => ref(obj, name) === -5 ? null : field(obj, name);
    for (const graph of refs) {
      if (!record(graph) || (field(graph, 'conversation_id') ?? field(graph, 'id')) !== conversation) continue;
      const mapping = field(graph, 'mapping');
      if (!record(mapping)) continue;
      const nodeFor = id => {
        const node = field(mapping, id);
        return validId(id) && record(node) && field(node, 'id') === id ? node : null;
      };
      if (!nodeFor(anchor)) continue;
      const current = field(graph, 'current_node');
      // Trust descendants only if the document's current branch passes through the actual displayed message.
      let start = anchor, includesTip = false;
      if (includeTail && validId(current)) {
        const checked = new Set();
        for (let id = current; nodeFor(id) && checked.size < MAX_NODES && !checked.has(id); id = field(nodeFor(id), 'parent')) {
          if (id === anchor) { start = current; includesTip = true; break; }
          checked.add(id);
        }
      }
      const path = [], seen = new Map();
      let cursor = start, complete = false, previous = null, textBudget = 8 * 1024 * 1024;
      while (validId(cursor) && seen.size < MAX_NODES) {
        if (seen.has(cursor)) {
          // Keep only the unambiguous suffix leading into a malformed cycle.
          path.length = seen.get(cursor);
          break;
        }
        const node = nodeFor(cursor);
        if (!node) { previous = cursor; break; }
        seen.set(cursor, path.length);
        const msg = field(node, 'message'), meta = field(msg, 'metadata'), content = field(msg, 'content');
        const role = field(field(msg, 'author'), 'role'), channel = field(msg, 'channel'), recipient = field(msg, 'recipient');
        const kind = field(content, 'content_type'), publicText = kind === 'text' || kind === 'multimodal_text';
        const hidden = field(meta, 'is_visually_hidden_from_conversation') || field(meta, 'is_user_system_message') ||
          field(meta, 'is_user_system') || field(meta, 'is_tool_output');
        if (publicText && !hidden && (!recipient || recipient === 'all') &&
            (role === 'user' || (role === 'assistant' && (!channel || channel === 'final')))) {
          const parts = field(content, 'parts'), limit = Math.min(MAX_TEXT, Math.max(160, textBudget));
          let text = '', truncated = false;
          for (const part of Array.isArray(parts) ? parts : []) {
            const value = refs[part];
            if (typeof value !== 'string' || !value || (role === 'assistant' && /^\s*::[^\s{]{1,48}\{/.test(value))) continue;
            const room = limit - text.length;
            if (text) text += '\n'.slice(0, room);
            truncated ||= value.length > limit - text.length;
            text += value.slice(0, limit - text.length);
            if (truncated) break;
          }
          textBudget -= text.length;
          const msgId = field(msg, 'id');
          path.push({role, ids: validId(msgId) && msgId !== cursor ? [msgId, cursor] : [cursor], text, truncated});
        }
        const parent = resolve(node, 'parent');
        if (!validId(parent)) {
          // A missing parent on a visible turn can mean a truncated window.
          complete = (parent === null || (parent === undefined && cursor === 'client-created-root')) &&
            (!msg || role === 'system' || cursor === 'client-created-root');
          const pageInfo = field(graph, 'page_info') || field(graph, 'pagination') || graph;
          if (field(pageInfo, 'has_previous_page') === true || field(pageInfo, 'has_more_before') === true) {
            complete = false;
            previous = field(pageInfo, 'previous_message_id') || path.at(-1)?.ids.at(-1);
          }
          break;
        }
        cursor = parent;
      }
      return {path, complete, previous, includesTip, visited: seen.size};
    }
    return null;
  }

  async function documentText(url, signal) {
    const response = await fetch(url, {method:'GET', mode:'same-origin', credentials:'same-origin', redirect:'error', cache:'no-store', signal});
    if (!response.ok || !/^text\/html\b/i.test(response.headers.get('content-type') || '') ||
        Number(response.headers.get('content-length')) > MAX_BYTES || !response.body) throw new Error('History unavailable');
    const reader = response.body.getReader(), decoder = new TextDecoder(), text = [];
    let total = 0;
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BYTES) { await reader.cancel(); throw new Error('History document limit'); }
        text.push(decoder.decode(value, {stream:true}));
      }
      text.push(decoder.decode());
      return text.join('');
    } finally { reader.releaseLock(); }
  }

  async function load(anchor, signal, includeTail) {
    const href = location.href, route = location.pathname, conversation = route.replace(/\/$/, '').split('/').pop();
    const cursors = new Set(), acceptedIds = new Set(), reverse = [];
    let cursor = anchor, complete = false, includesTip = false, visited = 0, budget = 8 * 1024 * 1024;
    while (validId(cursor) && !cursors.has(cursor) && visited < MAX_NODES && cursors.size < 256) {
      if (signal.aborted || location.pathname !== route) throw new Error('Conversation changed');
      const url = messageURL(href, cursor);
      if (!url) break;
      cursors.add(cursor);
      let page;
      try {
        const html = await documentText(url, AbortSignal.any([signal, AbortSignal.timeout(20000)]));
        if (signal.aborted || location.pathname !== route) break;
        page = readPage(html, conversation, cursor, includeTail && cursor === anchor);
      } catch { break; }
      if (!page) break;
      if (cursor === anchor) includesTip = page.includesTip;
      // Message-link pages can repeat their boundary. Accept one continuous run of
      // older records after that overlap; never insert a second copy of the boundary.
      const firstNew = page.path.findIndex(m => !m.ids.some(id => acceptedIds.has(id)));
      const older = firstNew >= 0 ? page.path.slice(firstNew) : [];
      if (older.some(m => m.ids.some(id => acceptedIds.has(id)))) break;
      for (const message of older) {
        for (const id of message.ids) acceptedIds.add(id);
        const limit = Math.max(160, budget);
        if (message.text.length > limit) { message.text = message.text.slice(0, limit); message.truncated = true; }
        budget -= message.text.length;
        reverse.push(message);
      }
      visited += page.visited;
      complete = page.complete;
      cursor = page.previous;
    }
    const messages = [];
    let turnKey = '';
    for (const msg of reverse.reverse()) {
      if (msg.role === 'user') turnKey = msg.ids[0];
      const last = messages.at(-1);
      if (msg.role === 'assistant' && last?.role === 'assistant' && last.turnKey === turnKey && turnKey) {
        last.ids = [...new Set([...last.ids, ...msg.ids])].slice(0, 32);
        const joined = [last.text, msg.text].filter(Boolean).join('\n\n');
        last.text = joined.slice(0, MAX_TEXT);
        last.truncated ||= msg.truncated || joined.length > MAX_TEXT;
      } else messages.push({...msg, turnKey});
    }
    return {messages, complete: complete && (!includeTail || includesTip)};
  }

  root.GTNextChatHistory = Object.freeze({load, messageURL, readPage});
  if (typeof module === 'object' && module.exports) module.exports = root.GTNextChatHistory;
})(globalThis);
