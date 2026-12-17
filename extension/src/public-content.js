/* Read public transcript content from ordinary properties or router references.
 * Chromium deduplicates a content-script URL across worlds in the same frame.
 * Keep the MAIN-world copy (page-public-content.js) byte-identical to this file.
 */
(function (root) {
  'use strict';
  const textKinds = new Set(['text','input_text','output_text','multimodal_text']);
  const mediaKinds = new Set(['image','image_url','output_image','image_asset_pointer','audio','audio_url','video','video_url']);
  const escape = s => s.replace(/([\\`*_[\]<>])/g,'\\$1');
  function webURL(s) {
    try { const u = new URL(s); return ['https:','http:'].includes(u.protocol) ? u.href : ''; }
    catch { return ''; }
  }
  function create(get, dereference = v => v) {
    const list = a => Array.isArray(a) ? Array.from({length:a.length},(_,i) => dereference(Object.getOwnPropertyDescriptor(a,i)?.value)) : [];
    const str = (v,k) => typeof get(v,k) === 'string' ? get(v,k) : '';
    const kind = v => str(v,'content_type') || str(v,'type');
    function part(v, assistant) {
      if (typeof v === 'string') return v;
      const type = kind(v);
      if (textKinds.has(type)) return str(v,'text');
      if (!assistant) return '';
      if (type === 'code' || type === 'output_code') {
        const code = str(v,'text') || str(v,'code');
        if (!code) return '';
        const lang = str(v,'language'), ticks = '`'.repeat((code.match(/`+/g) || []).reduce((n,s) => Math.max(n,s.length + 1),3));
        return ticks + (/^[\w+-]+$/.test(lang) ? lang : '') + '\n' + code + '\n' + ticks;
      }
      if (!mediaKinds.has(type)) return '';
      const image = type.includes('image'), source = get(v,'image_url');
      const href = webURL(str(v,'url') || (typeof source === 'string' ? source : str(source,'url')));
      const alt = escape(str(v,'alt') || str(v,'caption') || str(v,'title'));
      return href ? (image ? '!' : '') + '[' + (alt || (image ? '' : href)) + '](<' + href + '>)' : alt;
    }
    function body(content, assistant) {
      const type = kind(content), parts = Array.isArray(content) ? content : get(content,'parts');
      if (type && !textKinds.has(type)) return part(content,assistant);
      const values = Array.isArray(parts) ? list(parts) : [content];
      return values.map(v => {
        const text = part(v,assistant);
        return assistant ? text.replace(/^(?:\s*::[^\s{]{1,48}\{[^\r\n]*\}[ \t]*(?:\r?\n|$))+/, '') : text;
      }).filter(Boolean).join('\n');
    }
    function citations(text, references) {
      const appendix = new Set();
      for (const ref of list(references)) {
        const type = kind(ref);
        if (type && !['grouped_webpages','webpage','webpage_extended','web_citation','url_citation','citation'].includes(type)) continue;
        const items = [ref,...list(get(ref,'items'))], links = new Map();
        for (const item of items) {
          for (const source of [item,get(item,'metadata'),...list(get(item,'supporting_websites'))]) {
            const url = webURL(str(source,'url'));
            if (url) links.set(url,'['+escape(str(source,'title') || url)+'](<'+url+'>)');
          }
        }
        if (!links.size) continue;
        const marker = str(ref,'matched_text');
        if (marker && text.includes(marker)) {
          const label = marker.startsWith('\uE200') ? '' : marker + ' ';
          text = text.replace(marker,() => label + [...links.values()].join(' '));
        } else {
          for (const [url,link] of links) if (!text.includes(url)) appendix.add(link);
        }
      }
      return [text,...appendix].filter(Boolean).join('\n\n');
    }
    return {body,citations};
  }
  const supports = (type, assistant) => textKinds.has(type) || (assistant && (type === 'code' || type === 'output_code' || mediaKinds.has(type)));
  root.GTNextPublicContent = Object.freeze({create,supports});
  if (typeof module === 'object' && module.exports) module.exports = root.GTNextPublicContent;
})(globalThis);
