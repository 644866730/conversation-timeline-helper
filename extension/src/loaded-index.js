/* Merge the mounted window with the active transcript, or remember DOM windows as a fallback. */
(function (root) {
  'use strict';
  const C = root.GTNextCore || (typeof require === 'function' ? require('./core.js') : null);
  const TEXT_BUDGET = 32 * 1024 * 1024;
  const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 256 && !/\s/.test(id);
  const messageKey = (id, role) => 'message:' + id + ':' + role;

  function mergeAtAnchors(base, incoming, known) {
    const before = new Map(), live = new Map();
    let pending = [], lastAnchor = '';
    for (const item of incoming) {
      if (known.has(item.key)) {
        if (pending.length) before.set(item.key, pending);
        pending = []; lastAnchor = item.key;
        live.set(item.key, item);
      } else pending.push(item);
    }
    if (!lastAnchor) return [...base, ...pending];
    const output = [];
    for (const old of base) {
      if (before.has(old.key)) output.push(...before.get(old.key));
      output.push(live.get(old.key) || old);
      if (old.key === lastAnchor) output.push(...pending);
    }
    return output;
  }

  function prepareThread(messages) {
    if (!Array.isArray(messages) || messages.length > 50000) return [];
    const keys = new Set(), items = [];
    let budget = TEXT_BUDGET;
    for (const row of messages) {
      const role = row?.role;
      if (role !== 'user' && role !== 'assistant') continue;
      const messageIds = Array.isArray(row.ids) ? [...new Set(row.ids.slice(0, 32).filter(validId))] : [];
      const turnKey = validId(row.turnKey) ? row.turnKey : '';
      const turnAlias = turnKey && 'turn:' + turnKey + ':' + role;
      const key = messageIds.length ? messageKey(messageIds[0], role) : turnAlias;
      if (!key || keys.has(key)) continue;
      keys.add(key);
      const limit = Math.min(120000, Math.max(160, budget));
      const value = typeof row.text === 'string' ? row.text : '';
      const text = C.normalizeText(value.slice(0, limit));
      budget -= text.length;
      const placeholder = text ? null : {key: '[非文本消息或内容尚未呈现]', detail: ''};
      const aliases = [...messageIds.slice(1).map(id => messageKey(id, role)), turnAlias].filter(Boolean);
      items.push({key, role, text, preview: C.excerpt(text, 110), placeholder, aliases, messageIds,
        navigationKeys: turnKey ? [turnKey] : [], outline: [], target: null, content: null,
        native: true, source: 'chat-thread', truncated: row.truncated === true || value.length > limit,
        signature: key + ':' + C.hash(text)});
    }
    return items;
  }

  function mergeThread(thread, observed) {
    const byKey = new Map(thread.map(item => [item.key, item]));
    const byAlias = new Map();
    for (const item of thread) for (const alias of [item.key, ...item.aliases]) {
      byAlias.set(alias, byAlias.has(alias) && byAlias.get(alias) !== item ? null : item);
    }
    const best = new Map(), mounted = new Map();
    for (const item of observed) {
      const keys = item.messageIds?.length
        ? item.messageIds.map(id => messageKey(id, item.role))
        : [item.key, ...(item.aliases || [])];
      const branchItem = keys.map(key => byAlias.get(key)).find(Boolean);
      const live = item.target?.isConnected;
      if (!branchItem) {
        if (live) mounted.set(item.key, item);
        continue;
      }
      if (best.has(branchItem.key) && !live) continue;
      const preferred = !item.placeholder && item.text && (!item.truncated || !branchItem.text) ? item : branchItem;
      const merged = {...item, key: branchItem.key, text: preferred.text, preview: preferred.preview,
        placeholder: preferred.placeholder, truncated: preferred.truncated, signature: preferred.signature,
        messageIds: [...new Set([...branchItem.messageIds, ...(item.messageIds || [])])],
        navigationKeys: [...new Set([...branchItem.navigationKeys, ...(item.navigationKeys || [])])],
        aliases: [...new Set([...branchItem.aliases, item.key, ...(item.aliases || [])])].filter(key => key !== branchItem.key)};
      best.set(branchItem.key, merged);
      if (live) mounted.set(branchItem.key, merged);
    }
    const enriched = thread.map(item => best.get(item.key) || item);
    return mergeAtAnchors(enriched, [...mounted.values()], byKey);
  }

  function create() {
    let remembered = [], byTarget = new WeakMap(), inferredBatches = 0, truncated = 0;
    function reset() { remembered = []; byTarget = new WeakMap(); inferredBatches = 0; truncated = 0; }
    function collect(domItems, {direction = 'newer'} = {}) {
      const known = new Map(remembered.map(m => [m.key, m]));
      const aliases = new Map();
      for (const m of remembered) for (const alias of m.aliases || []) if (!known.has(alias)) aliases.set(alias, m.key);
      const incoming = [], live = new Map();
      for (const raw of domItems) {
        const d = {...raw, aliases: [...(raw.aliases || [])]};
        const canonical = aliases.get(d.key);
        if (canonical) { d.aliases.push(d.key); d.key = canonical; }
        const previous = d.target && byTarget.get(d.target);
        // Text-only streaming must not create a new dot for every token.
        // A stable native ID change, however, is a genuinely different message.
        if (previous && previous.role === d.role && !previous.native && known.has(previous.key) &&
            (d.text.startsWith(previous.text) || previous.text.startsWith(d.text))) {
          if (d.key !== previous.key) d.aliases.push(d.key);
          d.key = previous.key;
        }
        if (live.has(d.key)) continue;
        if (d.target) byTarget.set(d.target, {key: d.key, native: d.native, role: d.role, text: d.text});
        incoming.push(d); live.set(d.key, d);
      }
      const shared = incoming.filter(d => known.has(d.key));
      let output;
      if (!remembered.length) output = incoming;
      else if (!incoming.length) output = remembered;
      else if (shared.length) {
        // Insert new runs next to overlapping chronological anchors. DOM order
        // wins over positional hints, which may be renumbered after a prepend.
        output = mergeAtAnchors(remembered, incoming, known);
      } else {
        // Completely disjoint virtual windows need global position hints, or
        // failing that, the direction of the user's actual scrolling. No hidden
        // history is requested to discover the gap.
        const oldHints = remembered.map(m => m.orderHint), newHints = incoming.map(m => m.orderHint);
        const completeHints = oldHints.every(Number.isFinite) && newHints.every(Number.isFinite);
        let older = direction === 'older', hinted = false;
        if (completeHints) {
          const oldMin = oldHints.reduce((a,b)=>Math.min(a,b), Infinity), oldMax = oldHints.reduce((a,b)=>Math.max(a,b), -Infinity);
          const newMin = newHints.reduce((a,b)=>Math.min(a,b), Infinity), newMax = newHints.reduce((a,b)=>Math.max(a,b), -Infinity);
          if (newMax < oldMin) { older = true; hinted = true; }
          else if (newMin > oldMax) { older = false; hinted = true; }
        }
        if (!hinted) inferredBatches++;
        output = older ? [...incoming, ...remembered] : [...remembered, ...incoming];
      }
      let budget = 0; truncated = 0; const counts = {user: 0, assistant: 0};
      output = output.map((m, i) => {
        const current = live.get(m.key), next = {...m, target: current?.target || null, content: current?.content || null};
        next.text = String(next.text || '');
        budget += next.text.length;
        if (budget > TEXT_BUDGET) { next.text = next.preview || C.excerpt(next.text, 110); next.truncated = true; }
        if (next.truncated) truncated++;
        next.ordinal = i + 1; next.roleOrdinal = ++counts[next.role];
        return next;
      });
      // Only serializable message metadata/text survive the scan, never detached
      // React components, ancestors, event handlers or image/video DOM resources.
      remembered = output.map(m => ({...m, target: null, content: null}));
      return output;
    }
    function diagnostics() { return {inferredOrderBatches: inferredBatches, textTruncated: truncated}; }
    return {reset, collect, diagnostics};
  }
  root.GTNextLoadedIndex = Object.freeze({create, prepareThread, mergeThread});
  if (typeof module === 'object' && module.exports) module.exports = root.GTNextLoadedIndex;
})(globalThis);
