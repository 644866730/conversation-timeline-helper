/* Local bookmark data and transient comparison helpers. No DOM or storage access. */
(function (root) {
  'use strict';
  const C = root.GTNextCore || (typeof require === 'function' && require('./core.js'));
  const FORMAT = 'gpt-timeline-next-bookmarks';
  const LIMITS = Object.freeze({title:100, tags:12, tag:24, excerpt:4000, entries:20000, file:16*1024*1024});
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  function check(ok) { if (!ok) throw new Error('invalid-bookmark'); }
  function tags(raw) {
    check(typeof raw === 'string' || Array.isArray(raw));
    const list = typeof raw === 'string' ? raw.split(/[,，、\n]/u) : raw;
    const seen = new Set(), result = [];
    for (const field of list) {
      check(typeof field === 'string' && !/[,，、\n]/u.test(field));
      const tag = C.normalizeText(field), folded = tag.toLowerCase();
      check(tag.length <= LIMITS.tag);
      if (!tag || seen.has(folded)) continue;
      seen.add(folded); result.push(tag);
      check(result.length <= LIMITS.tags);
    }
    return result;
  }
  function belongs(key, url) {
    const scope = C.scopeFromURL(url);
    return C.isStarKey(key) && scope.persistent && key.startsWith(C.STAR_PREFIX+scope.key+':');
  }
  // Restrict outgoing paths to stable conversation routes. Never persist search,
  // share parameters, fragments, credentials or application URL redirects.
  function address(key, input) {
    if (typeof input !== 'string' || input.length > 2048) return '';
    try {
      const url = new URL(input);
      if (url.username || url.password || url.port || !belongs(key,url.href)) return '';
      const chat = /^\/(?:(?:g\/[\w-]+\/)?c|share)\/[\w-]+\/?$/;
      const gem = /^\/(?:u\/\d+\/)?(?:app|share|gem\/[\w-]+)\/[\w-]+\/?$/;
      if (!(C.platformFromURL(url.href) === 'gemini' ? gem : chat).test(url.pathname)) return '';
      return url.origin+url.pathname;
    } catch { return ''; }
  }
  function excerpt(value) {
    // Limit local copies by UTF-16 length, matching textarea.maxLength.
    return String(value || '').slice(0,LIMITS.excerpt).replace(/[\uD800-\uDBFF]$/,'');
  }
  function record(key, value) {
    check(C.isStarKey(key) && plain(value) && Number.isFinite(value.savedAt) && value.savedAt > 0 && value.savedAt <= 8640000000000000);
    const bare = {version:1,savedAt:value.savedAt};
    if (value.version === 1 || value.version == null) return bare;
    check(value.version === 2 && plain(value.details));
    const d = value.details;
    check(typeof d.title === 'string' && d.title.length <= LIMITS.title && Array.isArray(d.tags) && d.tags.length <= LIMITS.tags);
    check(typeof d.pinned === 'boolean');
    const details = {title:C.normalizeText(d.title),tags:tags(d.tags),pinned:d.pinned};
    if (d.url != null) {
      check(typeof d.url === 'string' && d.url !== '' && address(key,d.url) === d.url);
      details.url = d.url;
    }
    if (d.excerpt != null) {
      check(typeof d.excerpt === 'string' && d.excerpt.length <= LIMITS.excerpt);
      if (d.excerpt.trim()) details.excerpt = d.excerpt;
    }
    if (!details.title && !details.tags.length && !details.pinned && !details.url && !details.excerpt) return bare;
    return {...bare,version:2,details};
  }
  // Chat tabs need to know whether a star has extra fields and a valid
  // return address, never the saved text, labels or actual address.
  function marker(key,value) {
    if (!C.isStarKey(key) || !value?.details) return value;
    return {version:value.version,savedAt:value.savedAt,details:{canReturn:!!address(key,value.details.url)}};
  }
  function rows(data) {
    const list = [];
    for (const [key,value] of Object.entries(data)) {
      if (!C.isStarKey(key)) continue;
      try {
        const saved = record(key,value), details = saved.details || {};
        list.push({key,saved,details,site:details.url ? C.platformFromURL(details.url) : '', scope:key.split(':')[2]});
      } catch { /* Leave unknown on-disk records untouched. */ }
    }
    return list;
  }
  function filter(list, {query='',category='all',tag='',sort='newest',scope=''} = {}) {
    const words = C.normalizeText(query).toLowerCase().split(' ').filter(Boolean);
    return list.filter(({details:d,site,scope:s}) => {
      if (scope && s !== scope) return false;
      if (category === 'pinned' && !d.pinned || category === 'excerpt' && !d.excerpt ||
          category === 'basic' && (d.title || d.tags?.length || d.url || d.excerpt) ||
          ['gemini','chatgpt'].includes(category) && site !== category) return false;
      const labels = d.tags || [];
      if (tag && !labels.some(t => t.toLowerCase() === tag.toLowerCase())) return false;
      if (!words.length) return true;
      const text = [d.title,...labels,d.excerpt,site].join('\n').toLowerCase();
      return words.every(w => text.includes(w));
    }).sort((a,b) => Number(!!b.details.pinned)-Number(!!a.details.pinned) ||
      (sort === 'oldest' ? a.saved.savedAt-b.saved.savedAt : b.saved.savedAt-a.saved.savedAt) || a.key.localeCompare(b.key));
  }
  function backup(list, {links=false,excerpts=false} = {}) {
    check(list.length <= LIMITS.entries);
    const entries = list.map(({key,saved}) => {
      const copy = record(key,saved);
      if (copy.details) {
        if (links !== true) delete copy.details.url;
        if (excerpts !== true) delete copy.details.excerpt;
      }
      return [key,record(key,copy)];
    });
    return {format:FORMAT,version:2,createdAt:new Date().toISOString(),entries};
  }
  function readBackup(source) {
    check(plain(source) && source.format === FORMAT && [1,2].includes(source.version) &&
      Array.isArray(source.entries) && source.entries.length <= LIMITS.entries);
    const data = {};
    for (const entry of source.entries) {
      check(Array.isArray(entry) && entry.length === 2);
      const [key,value] = entry;
      check(C.isStarKey(key) && !Object.hasOwn(data,key) && plain(value));
      if (source.version === 2) check([1,2].includes(value.version) && (value.version !== 1 || !Object.hasOwn(value,'details')));
      data[key] = record(key,source.version === 1 ? {version:1,savedAt:value.savedAt} : value);
    }
    return data;
  }
  // v1 imports never erase v2 data. A richer backup can fill a bare star,
  // but a choice already made on this device always wins.
  function merge(imported, current) {
    const writes = {};
    let added = 0, enriched = 0, skipped = 0;
    for (const [key,item] of Object.entries(imported)) {
      const value = record(key,item);
      if (!Object.hasOwn(current,key)) { writes[key] = value; added++; continue; }
      const old = current[key];
      if (old?.version === 1 && !old.details && value.details && Number.isFinite(old.savedAt) && old.savedAt > 0) {
        writes[key] = {...value,savedAt:old.savedAt}; enriched++;
      } else skipped++;
    }
    return {writes,added,enriched,skipped};
  }
  function contextText(fields,entries) {
    const sections = fields.filter(f => f.value.trim()).map(f => '## '+f.label+'\n\n'+f.value.trim());
    for (const e of entries) sections.push('## '+e.heading+'\n\n'+e.body.replace(/\(<?data:image\/[^)\n]+>?\)/gi,'(…)'));
    return sections.join('\n\n');
  }
  // Exact line diff with a bounded middle, common prefix/suffix trimming,
  // and a plain-text fallback for input too large to compare interactively.
  function diff(left,right) {
    if (left.length + right.length > 240000) return null;
    const a = left.replace(/\r\n?/g,'\n').split('\n'), b = right.replace(/\r\n?/g,'\n').split('\n');
    if (a.length + b.length > 5000) return null;
    let start = 0, end = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    while (end < a.length-start && end < b.length-start && a.at(-1-end) === b.at(-1-end)) end++;
    const m = a.length-start-end, n = b.length-start-end, width = n+1;
    if ((m+1)*width > 800000) return null;
    const lcs = new Uint16Array((m+1)*width);
    for (let i=m-1;i>=0;i--) {
      for (let j=n-1;j>=0;j--) {
        const k = i*width+j;
        lcs[k] = a[start+i] === b[start+j] ? 1+lcs[k+width+1] : Math.max(lcs[k+width],lcs[k+1]);
      }
    }
    const lines = [];
    let added = 0, removed = 0, i = 0, j = 0;
    function both() { lines.push({op:'same',a:i+1,b:j+1,text:a[i]}); i++; j++; }
    while (i < start) both();
    while (i < a.length-end || j < b.length-end) {
      const k = (i-start)*width+j-start;
      if (i < a.length-end && j < b.length-end && a[i] === b[j]) both();
      else if (j === b.length-end || i < a.length-end && lcs[k+width] >= lcs[k+1]) {
        lines.push({op:'remove',a:i+1,text:a[i++]}); removed++;
      } else { lines.push({op:'add',b:j+1,text:b[j++]}); added++; }
    }
    while (i < a.length) both();
    return {lines,added,removed};
  }
  const api = Object.freeze({LIMITS,tags,belongs,address,excerpt,record,marker,rows,filter,backup,readBackup,merge,contextText,diff});
  root.GTNextWorkspaceCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
