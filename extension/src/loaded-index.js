/* Merge the mounted window with the active transcript, or remember DOM windows as a fallback. */
(function (root) {
  'use strict';
  const C = root.GTNextCore || (typeof require === 'function' ? require('./core.js') : null);
  const TEXT_BUDGET = 32 * 1024 * 1024;
  const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 256 && !/\s/.test(id);
  const messageKey = (id, role) => 'message:' + id + ':' + role;
  const pendingText = item => item.placeholder?.key === '[非文本消息或内容尚未呈现]' && item.placeholder.pending !== false;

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
      const parts = Array.isArray(row.parts) ? row.parts.filter(p => typeof p?.text === 'string').map(p => ({
        ids:Array.isArray(p.ids) ? p.ids.filter(validId).slice(0,32) : [], text:p.text
      })) : [];
      const limit = Math.min(120000, Math.max(160, budget));
      const value = parts.length ? parts.map(p => p.text).filter(Boolean).join('\n\n') : typeof row.text === 'string' ? row.text : '';
      const text = C.normalizeText(value.slice(0, limit));
      budget -= text.length;
      // Without a rendered row, an empty transcript record cannot confirm
      // whether this is non-text media or an unresolved reply. Warn on export.
      const placeholder = text ? null : {key: '[非文本消息或内容尚未呈现]', detail: '', pending:true};
      const aliases = [...new Set([...messageIds.slice(1), ...parts.flatMap(p => p.ids)].map(id => messageKey(id, role)).concat(turnAlias || []))].filter(k => k !== key);
      items.push({key, role, text, preview: C.excerpt(text, 110), placeholder, aliases, messageIds,
        branchTurn:turnKey, navigationKeys: turnKey ? [turnKey] : [], outline: [], target: null, content: null,
        native: true, source: 'chat-thread', truncated: row.truncated === true || value.length > limit,
        markdown:value, parts, signature: key + ':' + C.hash(text)});
    }
    return items;
  }

  // The model can be ahead of a streaming/virtualized DOM. Conversely, only
  // the DOM contains rendered cards and source links. Align common paragraphs
  // and retain the blocks on either side in their respective original order.
  function reconcileBody(source, rendered, mounted) {
    if (!source || rendered === source) return rendered;
    if (!rendered) return source;
    const plain = s => C.normalizeText(s.replace(/\]\((?:<[^>\n]*>|[^()\n]*)\)/g, ']')
      .replace(/^(?:#{1,6}|>+)\s+/gm,'').replace(/[\\`*_[\]]/g,''));
    function choose(a, b) {
      if (!a || a === b) return b;
      if (!b) return a;
      const x = plain(a), y = plain(b);
      if (y.includes(x)) return b;
      if (x.includes(y)) return a;
      return mounted ? b : a;
    }
    // Keep fenced code (including its blank lines) together during alignment.
    const blocks = s => {
      const out = [], lines = [];
      let closing = '';
      for (const line of s.split('\n')) {
        const fence = line.match(/^ {0,3}(`{3,}|~{3,})/);
        if (!closing && fence) closing = fence[1];
        else if (closing && line.trim().startsWith(closing) && !line.trim().replaceAll(closing[0],'')) closing = '';
        if (!closing && !line.trim()) {
          if (lines.length) { out.push(lines.join('\n')); lines.length = 0; }
        } else lines.push(line);
      }
      if (lines.length) out.push(lines.join('\n'));
      return out;
    };
    const a = blocks(source), b = blocks(rendered);
    if (a.length < 2 || b.length < 2) return choose(source,rendered);
    const positions = new Map(), out = [];
    a.forEach((s,i) => {const key = plain(s); positions.set(key,positions.has(key) ? -1 : i);});
    let left = 0, right = 0;
    for (let j = 0; j < b.length; j++) {
      const i = positions.get(plain(b[j]));
      if (i === undefined || i < left) continue;
      out.push(choose(a.slice(left,i).join('\n\n'), b.slice(right,j).join('\n\n')), b[j]);
      left = i + 1; right = j + 1;
    }
    if (!right) return choose(source,rendered);
    out.push(choose(a.slice(left).join('\n\n'), b.slice(right).join('\n\n')));
    return out.filter(Boolean).join('\n\n');
  }

  function replyBody(branch, fragments) {
    const parts = branch.parts.length ? branch.parts : [{ids:branch.messageIds, text:branch.markdown}];
    const slots = parts.map((_, i) => ({end:i, fragments:[]}));
    const positions = new Map(parts.flatMap((part,i) => part.ids.map(id => [id,i])));
    for (const f of fragments) {
      if (!f.markdown) continue;
      const matches = (f.messageIds || []).map(id => positions.get(id)).filter(Number.isInteger);
      const slot = slots[matches.length ? Math.min(...matches) : 0];
      slot.end = Math.max(slot.end, matches.length ? Math.max(...matches) : parts.length - 1);
      slot.fragments.push(f);
    }
    const bodies = [];
    for (let i = 0; i < slots.length;) {
      const start = i, group = [];
      let end = slots[i].end;
      while (i <= end) {
        end = Math.max(end,slots[i].end);
        group.push(...slots[i++].fragments);
      }
      const source = parts.slice(start,i).map(p => p.text).filter(Boolean).join('\n\n');
      const rendered = group.map(f => f.markdown).join('\n\n');
      bodies.push(reconcileBody(source, rendered, group.some(f => f.content?.isConnected)));
    }
    return bodies.filter(Boolean).join('\n\n');
  }

  function mergeThread(thread, observed) {
    const byKey = new Map(thread.map(item => [item.key, item]));
    const byAlias = new Map();
    for (const item of thread) for (const alias of [item.key, ...item.aliases]) {
      byAlias.set(alias, byAlias.has(alias) && byAlias.get(alias) !== item ? null : item);
    }
    const groups = new Map(), mounted = new Map();
    for (const item of observed) {
      const keys = item.messageIds?.length
        ? item.messageIds.map(id => messageKey(id, item.role))
        : [item.key, ...(item.aliases || [])];
      // A virtual wrapper can expose a secondary ID also used as another
      // turn's primary ID. Prefer the actual message over an alias collision.
      const branchItem = keys.map(key => byKey.get(key)).find(Boolean) ||
        keys.map(key => byAlias.get(key)).find(Boolean);
      const live = item.target?.isConnected;
      if (!branchItem) {
        if (live) mounted.set(item.key, item);
        continue;
      }
      if (!groups.has(branchItem.key)) groups.set(branchItem.key, []);
      groups.get(branchItem.key).push(item);
      if (live) mounted.set(branchItem.key, item);
    }
    const enriched = thread.map(branch => {
      const group = groups.get(branch.key);
      if (!group) return branch;
      const liveIds = new Set(group.filter(f => f.content?.isConnected && f.markdown).flatMap(f => f.messageIds || []));
      const fragments = group.filter(f => f.target?.isConnected || !f.messageIds?.length || !f.messageIds.every(id => liveIds.has(id)));
      const item = fragments.find(f => f.content?.isConnected) || fragments.find(f => f.target?.isConnected) || fragments[0];
      const preferred = !branch.text || (!item.placeholder && item.text && !item.truncated) ? item : branch;
      const markdown = branch.role === 'assistant' ? replyBody(branch,fragments) : item.markdown || branch.markdown;
      const text = fragments.length > 1 ? C.normalizeText(markdown.slice(0,120000)) : preferred.text;
      const merged = {...item, key:branch.key, branchTurn:branch.branchTurn, text, preview:C.excerpt(text,110), markdown,
        content: !item.placeholder || preferred === item ? item.content : null,
        placeholder: preferred.placeholder, truncated: fragments.length > 1 ? markdown.length > 120000 : preferred.truncated,
        signature: preferred.signature, domSignature:item.signature,
        messageIds: [...new Set([...branch.messageIds, ...fragments.flatMap(f => f.messageIds || [])])],
        navigationKeys: [...new Set([...branch.navigationKeys, ...fragments.flatMap(f => f.navigationKeys || [])])],
        aliases: [...new Set([...branch.aliases, ...fragments.flatMap(f => [f.key,...(f.aliases || [])])])].filter(k => k !== branch.key)};
      if (mounted.has(branch.key)) mounted.set(branch.key,merged);
      return merged;
    });
    return mergeAtAnchors(enriched, [...mounted.values()], byKey);
  }

  function create() {
    let remembered = [], byTarget = new WeakMap(), inferredBatches = 0, truncated = 0, pendingSerial = 0;
    let mountedKeys = new Set();
    function reset() { remembered = []; mountedKeys.clear(); byTarget = new WeakMap(); inferredBatches = 0; truncated = 0; pendingSerial = 0; }
    function collect(domItems, {direction = 'newer', promoted = new Map()} = {}) {
      const known = new Map(remembered.map(m => [m.key, m]));
      const aliases = new Map();
      for (const m of remembered) for (const alias of m.aliases || []) {
        if (!known.has(alias)) aliases.set(alias, aliases.has(alias) && aliases.get(alias) !== m.key ? null : m.key);
      }
      const incoming = [], live = new Map();
      // Occurrence numbers for identical anonymous prompts are local to the
      // mounted window. Reserve the old targets before a prepend can take
      // their keys. A new copy gets its own slot even if it is scanned first.
      const reserved = new Map(), nativeKeys = new Set(), nextOccurrence = new Map();
      for (const raw of domItems) {
        if (raw.native) nativeKeys.add(raw.key);
        if (!raw.target || pendingText(raw)) continue;
        const prior = byTarget.get(raw.target);
        if (prior && !prior.native && prior.role === raw.role && known.has(prior.key) &&
            !prior.pending && (raw.text.startsWith(prior.text) || prior.text.startsWith(raw.text))) {
          reserved.set(prior.key, raw.target);
        }
      }
      // Gemini replaces the entire optimistic last prompt (including its
      // wrapper) after the server assigns the turn ID. Require the same
      // preceding anchor and exact body. Equal text elsewhere is insufficient.
      // A response-container shell usually appears in the same render as
      // user-query, before model-response and the server turn ID exist.
      const lastRow = remembered.at(-1);
      const shell = lastRow?.role === 'assistant' && !lastRow.native && pendingText(lastRow) &&
        ['gemini-assistant-fallback','gemini-assistant'].includes(lastRow.source) ? lastRow : null;
      const tail = remembered.at(shell ? -2 : -1), anchor = remembered.at(shell ? -3 : -2);
      const outgoing = tail?.role === 'user' && !tail.native && tail.source === 'gemini-user' &&
        !tail.placeholder && !tail.truncated && tail.text && !reserved.has(tail.key) ? tail : null;
      for (const raw of domItems) {
        const d = {...raw, aliases: [...(raw.aliases || [])]};
        const previous = d.target && byTarget.get(d.target);
        const sameTarget = previous && previous.role === d.role && known.has(previous.key);
        // Two empty bubbles have the same fingerprint. Identify them by their
        // mounted targets until the site supplies text or a native ID.
        if (!d.native && d.target && pendingText(d)) {
          d.key = sameTarget ? previous.key : 'pending:' + d.role + ':' + ++pendingSerial;
        } else if (!d.native && sameTarget && reserved.get(previous.key) === d.target) {
          // Keep the same chronological slot while tokens stream into a text-only row.
          if (d.key !== previous.key && d.text !== previous.text && !known.has(d.key) && !aliases.has(d.key)) d.aliases.push(d.key);
          d.key = previous.key;
        } else {
          // An alias can recover an absent row, never replace another visible
          // target. In particular, a newly assigned ID frees occurrence #1 in
          // the DOM but its old text key still owns the original bookmark.
          const canonical = aliases.get(d.key);
          if (canonical && !nativeKeys.has(canonical) && !reserved.has(canonical) && !live.has(canonical)) {
            d.aliases.push(d.key); d.key = canonical;
          } else if (!d.native && d.key.startsWith('text:') && (reserved.has(d.key) || live.has(d.key) || aliases.has(d.key))) {
            const prefix = d.key.slice(0, d.key.lastIndexOf(':') + 1);
            let n = nextOccurrence.get(prefix) || 1;
            while (known.has(prefix+n) || live.has(prefix+n) || aliases.has(prefix+n)) n++;
            d.key = prefix + n;
            nextOccurrence.set(prefix, n + 1);
          }
          if (sameTarget && !previous.native && previous.key !== d.key &&
              (previous.pending || (d.native && reserved.get(previous.key) === d.target))) {
            promoted.set(previous.key, d.key);
            d.aliases.push(previous.key, ...(known.get(previous.key).aliases || []));
          }
        }
        if (outgoing && d.source === 'gemini-user' && d.role === 'user' && d.native &&
            d.key.startsWith('gemini-turn:') && !known.has(d.key) && !d.truncated && !d.placeholder &&
            d.text === outgoing.text && !live.has(outgoing.key) && !promoted.has(outgoing.key) &&
            (anchor ? anchor.native && incoming.at(-1)?.key === anchor.key : !incoming.length)) {
          promoted.set(outgoing.key,d.key);
          d.aliases.push(outgoing.key,...(outgoing.aliases || []));
        }
        // Transfer a pending reply only within the same confirmed pair.
        if (shell && tail?.role === 'user' && d.role === 'assistant' && d.native &&
            d.key.startsWith('gemini-turn:') && !known.has(d.key) && !live.has(shell.key) &&
            !promoted.has(shell.key) && incoming.at(-1)?.key === (promoted.get(tail.key) || tail.key) &&
            d.key === incoming.at(-1)?.key.replace(/:user$/, ':assistant')) {
          promoted.set(shell.key,d.key);
          d.aliases.push(shell.key,...(shell.aliases || []));
        }
        if (live.has(d.key)) continue;
        const last = known.get(d.key);
        const remount = !sameTarget || !mountedKeys.has(d.key) || previous?.recovering;
        const sameMessage = !d.messageIds?.length || !last?.messageIds?.length || d.messageIds.some(id => last.messageIds.includes(id));
        const partial = remount && sameMessage && last?.markdown && (d.markdown
          ? last.markdown.length > d.markdown.length && last.markdown.includes(d.markdown)
          : d.truncated);
        const recovering = !!(last && (pendingText(d) || partial) && (last.markdown || (!last.placeholder && last.text)));
        if (recovering) {
          // A virtual row may return in stages. Keep the known body while its
          // empty shell, abbreviated label or first paragraphs are mounted.
          Object.assign(d, {text:last.text, markdown:last.markdown, preview:last.preview, placeholder:last.placeholder || null, truncated:last.truncated, native:last.native,
            signature:last.signature, domSignature:raw.signature, content:null, outline:last.outline});
        }
        if (last?.aliases?.length) d.aliases = [...new Set([...d.aliases, ...last.aliases])];
        if (d.target) byTarget.set(d.target, {key: d.key, native: d.native, role: d.role, text: d.text, pending:pendingText(d), recovering});
        incoming.push(d); live.set(d.key, d);
      }
      // An anonymous shell has no durable identity or content to retain after
      // the site replaces its element. Real text, attachments and native IDs stay indexed.
      remembered = remembered.filter(item => item.native || !pendingText(item) || live.has(item.key) || promoted.has(item.key));
      if (promoted.size) {
        remembered = remembered.filter(item => !promoted.has(item.key) || !known.has(promoted.get(item.key)))
          .map(item => promoted.has(item.key) ? {...item, key:promoted.get(item.key)} : item);
        for (const key of promoted.values()) known.set(key, live.get(key));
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
      mountedKeys = new Set(live.keys());
      return output;
    }
    function diagnostics() { return {inferredOrderBatches: inferredBatches, textTruncated: truncated}; }
    return {reset, collect, diagnostics};
  }
  root.GTNextLoadedIndex = Object.freeze({create, prepareThread, mergeThread});
  if (typeof module === 'object' && module.exports) module.exports = root.GTNextLoadedIndex;
})(globalThis);
