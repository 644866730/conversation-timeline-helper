/* Map normalized search offsets back to the same sanitized, visible message
 * tree the adapter reads. Never wrap, rewrite or inject HTML into the site. */
(function (root) {
  'use strict';
  const C = root.GTNextCore, A = root.GTNextAdapter, R = root.GTNextReadingCore;
  const blocks = 'p,div,li,pre,h1,h2,h3,h4,h5,h6,tr,th,td,br,figure,figcaption,caption';
  function map(item) {
    if (!item?.content?.isConnected) return null;
    const {nodes,origins} = A.readingTree(item.content,item.role);
    let text = '', gap = false;
    const runs = [];
    function visit(node,parent) {
      if (node.nodeType === Node.TEXT_NODE) {
        const source = origins.get(node), value = node.nodeValue;
        let last = 0;
        for (const match of value.matchAll(/\S+/gu)) {
          if (text && (gap || match.index !== last)) text += ' ';
          gap = false;
          const start = text.length; text += match[0];
          runs.push({source,parent,start,end:text.length,offset:match.index});
          last = match.index + match[0].length;
        }
        if (last < value.length) gap = true;
        return;
      }
      const block = node.matches(blocks);
      if (block) gap = true;
      for (const child of node.childNodes) visit(child,origins.get(node) || parent);
      if (block) gap = true;
    }
    for (const node of nodes) { gap = true; visit(node,null); }
    function range(start,end) {
      if (start < 0 || end <= start || end > text.length) return null;
      const a = runs.find(r => r.end > start), b = runs.findLast(r => r.start < end);
      if (!a?.source?.isConnected || !b?.source?.isConnected || a.source.getRootNode() !== b.source.getRootNode()) return null;
      try {
        const result = document.createRange();
        result.setStart(a.source,a.offset + Math.max(0,start-a.start));
        result.setEnd(b.source,b.offset + Math.min(end,b.end)-b.start);
        if (!result.collapsed && result.getBoundingClientRect().height > 0) return result;
      } catch { /* a streaming renderer replaced a text node */ }
      return null;
    }
    function offsets(selection) {
      let start = -1, end = -1;
      for (const run of runs) {
        const s = run.source;
        if (!s || !selection.intersectsNode(s)) continue;
        const lo = s === selection.startContainer ? Math.max(0,selection.startOffset-run.offset) : 0;
        const hi = s === selection.endContainer ? Math.min(run.end-run.start,selection.endOffset-run.offset) : run.end-run.start;
        if (hi <= lo) continue;
        if (start === -1) start = run.start + lo;
        end = run.start + hi;
      }
      if (end <= start || end-start > 12000) return null;
      const excerpt = text.slice(start,end);
      // Reject selections crossing omitted controls, drafts or hidden content.
      if (C.normalizeText(selection.toString()).replace(/\s/gu,'') !== excerpt.replace(/\s/gu,'')) return null;
      return {start,end,text:C.hash(text),excerpt};
    }
    const elements = selector => nodes.flatMap(n => [...(n.matches(selector) ? [n] : []),...n.querySelectorAll(selector)]);
    return {text,range,offsets,elements,origins};
  }
  function searchAnchor(item,regex,n,expected) {
    const tree = map(item);
    if (!tree || R.countHits(tree.text,regex) !== expected) return null;
    const point = R.hitAt(tree.text,regex,n);
    return point ? tree.range(point.start,point.end) : null;
  }
  function resourceAnchor(item,resource) {
    const tree = map(item);
    if (!tree) return null;
    const {kind,index,value} = resource;
    const selector = {code:'pre',table:'table',link:'a[href],[data-url],[data-source-url]',math:'[data-gtn-math]',image:'img,canvas'}[kind];
    if (!selector) return null;
    const nodes = tree.elements(selector).filter(node => kind !== 'code' || node.textContent.trim());
    const matches = node => {
      if (!node) return false;
      if (kind === 'link') {
        const href = node.getAttribute('href') || node.getAttribute('data-url') || node.getAttribute('data-source-url');
        try { return !!href && R.safeLink(new URL(href,document.baseURI).href) === value; } catch { return false; }
      }
      if (kind === 'image') return resource.local ?
        C.normalizeText(node.getAttribute('alt') || node.getAttribute('aria-label')) === C.normalizeText(value) :
        R.safeLink(node.getAttribute('data-gtn-image')) === value;
      if (kind === 'table') {
        const rows = [...node.querySelectorAll('tr')].filter(row => row.closest('table') === node);
        return rows.length === resource.rows && rows[0]?.cells.length === resource.cols &&
          C.normalizeText([...rows[0].cells].map(cell => cell.textContent).join(' · ')) === C.normalizeText(resource.label);
      }
      return C.normalizeText(node.textContent) === C.normalizeText(value);
    };
    let match = nodes[index];
    if (!matches(match)) {
      const other = nodes.filter(matches);
      if (other.length !== 1) return null;
      match = other[0];
    }
    const source = tree.origins.get(match);
    return source?.isConnected && source.getBoundingClientRect().height ? source : null;
  }
  function paint(name,ranges) {
    if (!root.CSS?.highlights || !root.Highlight) return false;
    const key = 'gtn-ct-' + name;
    if (!ranges.length) { CSS.highlights.delete(key); return true; }
    const highlight = new Highlight(...ranges);
    if (name === 'hit') highlight.priority = 10;
    CSS.highlights.set(key,highlight);
    return true;
  }
  function highlighter(shadow,el) {
    let timer = 0, overlay = null;
    function clear() {
      clearTimeout(timer);
      paint('hit',[]);
      overlay?.remove(); overlay = null;
    }
    function flash(node) {
      clear();
      if (!node) return;
      if (!(node instanceof Range) || !paint('hit',[node])) {
        const rect = node.getBoundingClientRect();
        overlay = el('div','reading-flash');
        Object.assign(overlay.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
        shadow.append(overlay);
      }
      timer = setTimeout(clear,2300);
    }
    return {clear,flash};
  }
  root.GTNextReadingDOM = Object.freeze({map,searchAnchor,resourceAnchor,paint,highlighter});
})(globalThis);
