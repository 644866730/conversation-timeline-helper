/* Pure operations on the current branch. No browser, network or storage access. */
(function (root) {
  'use strict';
  const C = root.GTNextCore || require('./core.js');
  const MARK = 'gtn:mark:', PROGRESS = 'gtn:progress:', MAX_AGE = 90 * 86400000;
  const colors = ['gold', 'green', 'red'];
  const fingerprint = value => typeof value === 'string' && /^[0-9a-f]{16}$/.test(value);
  function canPair(prompt, answer) {
    // Refuse to pair across a known gap in a virtualized transcript.
    const gemini = item => /^gemini-turn:(.+):(user|assistant)$/.exec(item.key)?.[1];
    const a = gemini(prompt), b = gemini(answer);
    if (a || b) return !!a && a === b;
    if (answer.branchTurn) return prompt.branchTurn === answer.branchTurn || !!prompt.messageIds?.includes(answer.branchTurn);
    if (Number.isFinite(prompt.orderHint) && Number.isFinite(answer.orderHint) &&
        Math.abs(Math.floor(answer.orderHint / 1000) - Math.floor(prompt.orderHint / 1000)) > 1) return false;
    return true;
  }
  function turns(items) {
    const groups = [], numbered = [], byKey = new Map();
    for (const item of items) {
      let group = groups.at(-1);
      const prompt = item.role === 'user';
      if (prompt || !group?.prompt || !canPair(group.prompt,item) ||
          (group.replies.length && !item.branchTurn && !item.key.startsWith('gemini-turn:'))) {
        group = {number:prompt ? numbered.length + 1 : 0, prompt:prompt ? item : null, replies:[], items:[]};
        groups.push(group);
        if (prompt) numbered.push(group);
      }
      group.items.push(item);
      if (!prompt) group.replies.push(item);
      byKey.set(item.key,group);
    }
    return {groups,numbered,byKey};
  }
  // Reject the whole request on bad input. Never silently export the valid
  // prefix of a range, or expand beyond the actual number of prompts.
  function parseRanges(input,total) {
    if (!Number.isSafeInteger(total) || total < 1 || typeof input !== 'string' || input.length > 1000) return null;
    const numbers = new Set();
    for (const part of input.trim().split(/[,，、]/u)) {
      const match = /^\s*(\d{1,7})(?:\s*[-–—~～至]\s*(\d{1,7}))?\s*$/u.exec(part);
      if (!match) return null;
      const lo = Number(match[1]), hi = Number(match[2] || match[1]);
      if (lo < 1 || hi < lo || hi > total) return null;
      for (let n = lo; n <= hi; n++) numbers.add(n);
    }
    return [...numbers].sort((a,b) => a-b);
  }
  function stamp(item) {
    return C.hash(item.role + '\n' + (item.markdown || item.text || ''));
  }
  // Keep the chosen identities and content versions, never an ordinal,
  // query result index, live DOM reference, or cached transcript copy.
  function pick(group) {
    return group.items.map(item => ({key:item.key,role:item.role,stamp:stamp(item)}));
  }
  function resolvePicks(picks,index,find,repliesOnly = false) {
    const selected = new Set(), keys = new Map(), changedKeys = new Set();
    let incomplete = 0;
    for (const [id,snapshot] of picks) {
      const current = snapshot.map(p => find(p.key));
      const group = index.byKey.get(current[0]?.key);
      if (group) keys.set(group,id);
      // A regenerated reply, new branch, or changed pairing needs explicit
      // review. A promoted alias is fine if the same content survived.
      if (!group || current.length !== group.items.length || current.some((item,i) =>
          !item || group.items[i] !== item || item.role !== snapshot[i].role || stamp(item) !== snapshot[i].stamp)) {
        changedKeys.add(id); continue;
      }
      if (!group.prompt || !group.replies.length || group.items.some(m => m.placeholder?.pending)) incomplete++;
      selected.add(group);
    }
    const ordered = index.groups.filter(g => selected.has(g));
    return {keys,changedKeys,incomplete,groups:ordered,messages:ordered.flatMap(g => repliesOnly ? g.replies : g.items)};
  }
  function pattern(query) {
    const terms = [...new Set(C.normalizeText(query).split(' ').filter(term => term && !/^#\d+$/.test(term)))];
    if (!terms.length) return null;
    const escaped = terms.sort((a,b) => b.length-a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
    return new RegExp(escaped.join('|'),'giu');
  }
  function countHits(text,regex) {
    if (!regex) return 0;
    regex.lastIndex = 0;
    let count = 0;
    while (regex.exec(text)) count++;
    return count;
  }
  function hitAt(text,regex,index) {
    if (!regex) return null;
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(text))) {
      if (!index--) return {start:match.index,end:regex.lastIndex};
    }
    return null;
  }
  function searchIndex(messages,query) {
    const regex = pattern(query), rows = new Map();
    let count = 0;
    if (C.normalizeText(query)) for (const item of messages) {
      let hits = countHits(item.text,regex);
      if (item.truncated && item.markdown) hits = Math.max(hits,countHits(C.fullSearchText(item),regex));
      // Metadata matches (e.g. #12) still have exactly one navigation stop.
      rows.set(item.key,{start:count,hits});
      count += Math.max(hits,1);
    }
    return {count,rows,regex};
  }
  function safeLink(value) {
    try {
      const url = new URL(value);
      if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
    } catch { /* malformed or relative source */ }
    return '';
  }
  function plain(tokens) {
    return (tokens || []).map(token => {
      if (token.type === 'br') return ' ';
      if (token.type === 'html') return '';
      return token.tokens ? plain(token.tokens) : token.text || '';
    }).join('');
  }
  function tsvCell(value) {
    const text = value.replace(/[\t\r\n]+/g,' ').trim();
    // Formula-like untrusted cells must paste as text in spreadsheets.
    return /^[=+@\-＝＋＠－]/u.test(text) ? "'" + text : text;
  }
  // A separate lexer protects math operators from Markdown emphasis parsing.
  // Never mutate the shared renderer used by other extension pages.
  const lexers = new WeakMap();
  function contentLexer(marked) {
    if (!lexers.has(marked)) {
      const math = {
        name:'gtnMath',level:'inline',start:source => source.indexOf('$'),
        tokenizer(source) {
          const match = /^(\$\$?)([^$]{1,8000}?)\1(?!\$)/u.exec(source);
          if (!match || match[1] === '$' && /^\s|\s$/u.test(match[2])) return;
          const text = match[2].trim();
          if (!text || /^\d+(?:[,.]\d+)?$/.test(text)) return;
          return {type:'gtnMath',raw:match[0],text};
        }
      };
      lexers.set(marked,new marked.Marked({gfm:true,breaks:false,extensions:[math]}));
    }
    return lexers.get(marked);
  }
  function resources(markdown,marked = root.marked) {
    if (!markdown || !marked) return [];
    const result = [], counts = Object.create(null);
    const add = (kind,label,value,extra = {}) => {
      if (!value) return;
      const index = counts[kind] || 0; counts[kind] = index + 1;
      result.push({kind,index,label:C.excerpt(label,140),value,...extra});
    };
    try {
      // Tokenize only. No HTML rendering, no image loading and no execution.
      const engine = contentLexer(marked);
      const tokens = engine.lexer(markdown);
      engine.walkTokens(tokens,token => {
        if (token.type === 'code' && token.text.trim()) {
          add('code',token.text.trim().split(/\r?\n/)[0],token.text,{language:(token.lang || '').split(/\s/)[0].slice(0,40)});
        } else if (token.type === 'table') {
          const rows = [token.header,...token.rows].map(row => row.map(cell => plain(cell.tokens).trim()));
          add('table',rows[0].join(' · '),rows.map(row => row.map(tsvCell).join('\t')).join('\n'),{rows:rows.length,cols:rows[0].length});
        } else if (token.type === 'link') {
          const href = safeLink(token.href);
          if (href) add('link',plain(token.tokens) || href,href,{domain:new URL(href).hostname});
        } else if (token.type === 'image') {
          const href = safeLink(token.href);
          add('image',token.text || href || '🖼',href || token.text || '🖼',{local:!href});
        } else if (token.type === 'gtnMath') add('math',token.text,token.text);
      });
    } catch { /* unsupported Markdown must not interrupt the directory */ }
    return result;
  }
  function validMark(value) {
    return !!value && value.v === 1 && fingerprint(value.item) && fingerprint(value.text) &&
      Number.isSafeInteger(value.start) && value.start >= 0 && Number.isSafeInteger(value.end) && value.end > value.start &&
      value.end-value.start <= 12000 && colors.includes(value.color) && typeof value.note === 'string' &&
      value.note.length <= 1000 && Number.isFinite(value.time);
  }
  function validProgress(value,now = Date.now()) {
    return !!value && value.v === 1 && fingerprint(value.item) &&
      Number.isFinite(value.offset) && Math.abs(value.offset) < 1e7 && Number.isFinite(value.time) &&
      now >= value.time && now-value.time <= MAX_AGE;
  }
  const api = Object.freeze({MARK,PROGRESS,MAX_AGE,colors,turns,parseRanges,pick,resolvePicks,stamp,pattern,
    countHits,hitAt,searchIndex,resources,safeLink,validMark,validProgress});
  root.GTNextReadingCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
