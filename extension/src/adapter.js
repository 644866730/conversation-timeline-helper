/* DOM-only adapter. Does not read cookies, React internals, network traffic or APIs.
 * Evidence and limitations: docs/COMPATIBILITY.md. Add future selectors here.
 */
(function (root) {
  'use strict';
  const C = root.GTNextCore;
  const DECLARED_PLATFORM = C.platformFromURL(location.href);
  let inferredBody = null, inferredPlatform = 'chatgpt';
  const ROLE_MARKERS = [
    {name: 'chat-work-user', role: 'user', selector: '[data-content-search-unit-key$=":user"]', priority: 100},
    {name: 'chat-work-assistant', role: 'assistant', selector: '[data-content-search-unit-key$=":assistant"]', priority: 100},
    {name: 'chat-work-search-user', role: 'user', selector: '[data-chatgpt-search-unit-key$=":user"]', priority: 95},
    {name: 'chat-work-search-assistant', role: 'assistant', selector: '[data-chatgpt-search-unit-key$=":assistant"]', priority: 95},
    {name: 'data-turn-user', role: 'user', selector: '[data-turn="user"]', priority: 90},
    {name: 'data-turn-assistant', role: 'assistant', selector: '[data-turn="assistant"]', priority: 90},
    {name: 'legacy-user', role: 'user', selector: '[data-message-author-role="user"]', priority: 85},
    {name: 'legacy-assistant', role: 'assistant', selector: '[data-message-author-role="assistant"]', priority: 85},
    {name: 'message-role-user', role: 'user', selector: '[data-message-role="user"]', priority: 85},
    {name: 'message-role-assistant', role: 'assistant', selector: '[data-message-role="assistant"]', priority: 85},
    {name: 'user-bubble', role: 'user', selector: '[data-user-message-bubble]:not([data-user-message-bubble="false"])', priority: 70},
    {name: 'assistant-body', role: 'assistant', selector: '[data-assistant-markdown-root], [data-assistant-markdown], [data-markdown-text-style="assistant-message"], [data-turn-key] [data-response-body], [data-testid^="conversation-turn-"] [data-response-body]', priority: 65},
    {name: 'assistant-prose', role: 'assistant', selector: ':is([data-turn-key],[data-testid^="conversation-turn-"]) .markdown.prose', priority: 50}
  ];
  const GEMINI_MARKERS = [
    {name:'gemini-user',role:'user',selector:'user-query',priority:120},
    {name:'gemini-assistant',role:'assistant',selector:'model-response',priority:120},
    {name:'gemini-user-fallback',role:'user',selector:'user-query-content, .user-query-bubble-with-background',priority:70},
    {name:'gemini-assistant-fallback',role:'assistant',selector:'response-container, model-response-content',priority:70},
    {name:'gemini-message-content',role:'assistant',selector:'share-turn-viewer message-content, .conversation-container message-content, :is(share-turn-viewer,.conversation-container) .markdown-main-panel',priority:60}
  ];
  const TURN_SELECTOR = '[data-turn-key], [data-testid^="conversation-turn-"], [data-turn="user"], [data-turn="assistant"], [data-message-role="user"], [data-message-role="assistant"], user-query, model-response';
  const MESSAGE_SELECTOR = TURN_SELECTOR + ', [data-message-author-role], [data-content-search-unit-key]';
  const CHATGPT_SCROLL = '.thread-scroll-container';
  const CHATGPT_TAIL = 'button[class~="group/scroll-to-bottom"]';
  const CHATGPT_STOP = 'button[data-testid="stop-button"]';
  const CHATGPT_TURNS = MESSAGE_SELECTOR + ', [data-chatgpt-search-unit-key]';
  const CHATGPT_STREAMING = '[data-is-streaming="true"]';
  const CHATGPT_BUSY = '[role="status"][aria-busy="true"], [data-response-body][aria-busy="true"]';
  const CHATGPT_REPLY = '[data-response-body], [data-message-author-role="assistant"], [data-message-role="assistant"], [data-assistant-markdown-root], [data-content-search-unit-key$=":assistant"], [data-chatgpt-search-unit-key$=":assistant"]';
  const CHATGPT_PROMPT = ROLE_MARKERS.filter(rule => rule.role === 'user').map(rule => rule.selector).join(',');
  const GEMINI_HISTORY = 'infinite-scroller[data-test-id="chat-history-container"], infinite-scroller.chat-history, [data-test-id="chat-history-container"].chat-history';
  const EXCLUDED = 'nav, aside, [role="navigation"], [role="dialog"], [inert], form, [contenteditable="true"], #' + C.HOST_ID;
  const TEXT_SKIP = 'script,style,noscript,template,iframe,mat-icon,gem-icon,gem-icon-button,[role="toolbar"],[hidden],[inert],.sr-only,.cdk-visually-hidden,.visually-hidden,.screen-reader-user-query-label,form,textarea,[contenteditable="true"],[contenteditable="plaintext-only"]';
  const FILE_CARD = 'user-query-file-preview,user-query-file-carousel,.attachment-container,[data-testid="file-attachment"],[data-testid="attachment"]';
  const USER_CONTEXT = '.quoted-text,.quoted-message,[data-testid="quoted-message"],[data-testid="quoted-text"],[data-testid="reply-to-context"],.reply-to-context,.file-preview-container,' + FILE_CARD;
  const ASSISTANT_CONTEXT = 'model-thoughts,model-thoughts-v2,[data-testid="thinking-block"],[data-message-author-role="tool"],[data-message-author-role="system"],response-container-header,.response-container-header,message-actions,.response-actions,[data-testid="message-actions"]';
  const CITATION = 'sup,cite,source-footnote,source-inline-chip,source-chip,source-card,.source-card,[data-citation-index],[data-testid*="citation"],[data-testid*="source"],[data-source-url],.citation,.citation-chip,.source-chip';
  const USER_TEXT = '[data-user-message-copy],.query-text-line,.whitespace-pre-wrap';
  const USER_BODY = USER_TEXT + ',.query-text,.user-query-bubble-with-background,[data-user-message-bubble]:not([data-user-message-bubble="false"])';
  const ASSISTANT_BODY = 'message-content,.markdown-main-panel,.markdown,[class~="prose"],[data-assistant-markdown-root],[data-assistant-markdown],[data-markdown-text-style="assistant-message"],[data-response-body]';
  const ROLE_TURN = {user:'user-query,[data-turn="user"],[data-message-role="user"]',
    assistant:'model-response,[data-turn="assistant"],[data-message-role="assistant"]'};
  const copyDocument = document.implementation.createHTMLDocument('');
  let bitmapCache = new WeakMap();
  const rasterURL = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i;
  function webURL(value) {
    if (!value) return '';
    try {
      const url = new URL(value, document.baseURI);
      return ['https:','http:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  }
  // Keep pixels already available to this tab. The print page can render these
  // offline. A cross-origin image that disallows pixel access keeps its source link.
  function imageSource(node) {
    const canvas = node.localName === 'canvas';
    const src = canvas ? '' : node.currentSrc || node.getAttribute('src') || '';
    if (rasterURL.test(src)) return src;
    if (!canvas && (!node.complete || !node.naturalWidth)) return webURL(src);
    const previous = bitmapCache.get(node);
    if (!canvas && previous?.src === src) return previous.result;
    let result = webURL(src);
    try {
      const buffer = canvas ? node : document.createElement('canvas');
      if (!canvas) {
        buffer.width = node.naturalWidth; buffer.height = node.naturalHeight;
        buffer.getContext('2d').drawImage(node, 0, 0);
      }
      const data = buffer.toDataURL('image/png');
      if (rasterURL.test(data)) result = data;
    } catch { /* Cross-origin pixels can only be referenced by their source. */ }
    if (!canvas) bitmapCache.set(node, {src, result});
    return result;
  }
  // Serialize diagram geometry and labels, without scripts, external resources
  // or event handlers. SVG images retain vector detail in the browser's PDF.
  const svgTags = new Set('svg g defs symbol clipPath mask marker path line polyline polygon rect circle ellipse text tspan title desc use linearGradient radialGradient stop'.split(' '));
  const svgAttrs = new Set('id x y x1 y1 x2 y2 dx dy cx cy r rx ry width height d points viewBox preserveAspectRatio transform offset gradientUnits gradientTransform markerWidth markerHeight refX refY orient markerUnits textLength lengthAdjust'.split(' '));
  const svgStyles = 'color fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-dasharray stroke-linejoin stroke-linecap opacity font-family font-size font-weight text-anchor dominant-baseline marker-start marker-mid marker-end clip-path stop-color'.split(' ');
  function diagramImage(svg) {
    const labels = query(svg,'title,desc,text,foreignObject').map(e => e.textContent.trim()).filter(Boolean);
    if (!labels.length && !svg.matches('[role="img"],figure svg,.mermaid svg')) return null;
    function clone(node) {
      if (node.nodeType === Node.TEXT_NODE) return copyDocument.createTextNode(node.nodeValue);
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      const tag = node.localName;
      if (tag === 'foreignObject') {
        const label = copyDocument.createElementNS(svg.namespaceURI,'text');
        label.setAttribute('x',node.getAttribute('x') || '0');
        label.setAttribute('y',String((parseFloat(node.getAttribute('y')) || 0) + 14));
        label.textContent = node.textContent.trim();
        return label;
      }
      if (!svgTags.has(tag)) return null;
      const out = copyDocument.createElementNS(svg.namespaceURI,tag), style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return null;
      for (const a of node.attributes) {
        if (svgAttrs.has(a.name)) out.setAttribute(a.name,a.value);
        else if (tag === 'use' && a.localName === 'href' && /^#[\w:.-]+$/.test(a.value)) out.setAttribute('href',a.value);
      }
      for (const key of svgStyles) {
        const v = style.getPropertyValue(key);
        if (v && (!v.includes('url(') || /^url\(["']?#[\w:.-]+["']?\)$/.test(v))) out.setAttribute(key,v);
      }
      for (const child of node.childNodes) { const kept = clone(child); if (kept) out.append(kept); }
      return out;
    }
    const graphic = clone(svg);
    if (!graphic) return null;
    if (!graphic.hasAttribute('viewBox')) {
      const {width,height} = svg.getBoundingClientRect();
      if (width && height) graphic.setAttribute('viewBox','0 0 '+width+' '+height);
    }
    const img = copyDocument.createElement('img');
    img.alt = svg.getAttribute('aria-label') || labels.join(' · ');
    img.setAttribute('data-gtn-image','data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(graphic)));
    return img;
  }
  function mathText(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue.trim();
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches('annotation,annotation-xml')) return '';
    const parts = Array.from(node.childNodes).map(mathText).filter(Boolean);
    const [a = '',b = '',c = ''] = parts;
    switch (node.localName) {
      case 'mfrac': return '\\frac{'+a+'}{'+b+'}';
      case 'msqrt': return '\\sqrt{'+parts.join(' ')+'}';
      case 'mroot': return '\\sqrt['+b+']{'+a+'}';
      case 'msup': return '{'+a+'}^{'+b+'}';
      case 'msub': return '{'+a+'}_{'+b+'}';
      case 'msubsup': return '{'+a+'}_{'+b+'}^{'+c+'}';
      case 'mover': return '\\overset{'+b+'}{'+a+'}';
      case 'munder': return '\\underset{'+b+'}{'+a+'}';
      case 'mtable': return '\\begin{matrix}'+parts.join(' \\\\ ')+'\\end{matrix}';
      case 'mtr': return parts.join(' & ');
      default: return parts.join(' ');
    }
  }
  let cache = new WeakMap();
  function invalidateTextCache(records) {
    if (!records) { cache = new WeakMap(); return; }
    for (const {target} of records) {
      if (target?.localName === 'img') bitmapCache.delete(target);
      for (let node = target; node; node = node.parentElement) cache.delete(node);
    }
  }

  function query(scope, selector) { try { return Array.from(scope.querySelectorAll(selector)); } catch { return []; } }
  function validateSelector(selector, language = 'auto') {
    if (!selector) return '';
    try { document.createDocumentFragment().querySelector(selector); return ''; }
    catch { return root.GTNextI18n ? root.GTNextI18n.t('CSS 选择器语法无效',{},language) : 'CSS 选择器语法无效'; }
  }
  function rendered(element) {
    if (!element.isConnected || element.closest('[hidden], [aria-hidden="true"], ' + EXCLUDED)) return false;
    if (getComputedStyle(element).display === 'contents') {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length > 0;
    }
    // checkVisibility intentionally keeps content-visibility:auto off-screen turns.
    if (typeof element.checkVisibility === 'function' && !element.checkVisibility({checkVisibilityCSS: true, contentVisibilityAuto: false})) return false;
    if (getComputedStyle(element).visibility === 'hidden') return false;
    const box = element.getBoundingClientRect();
    return box.width > 0 || box.height > 0 || element.getClientRects().length > 0;
  }
  function platform() {
    if (DECLARED_PLATFORM !== 'unknown') return DECLARED_PLATFORM;
    // Local fixture/demo support without weakening the manifest's host boundary.
    if (inferredBody !== document.body) {
      inferredBody = document.body;
      inferredPlatform = document.querySelector('chat-window, share-turn-viewer, infinite-scroller[data-test-id="chat-history-container"]') ? 'gemini' : 'chatgpt';
    }
    return inferredPlatform;
  }
  function chooseScope() {
    if (platform() === 'gemini') {
      const candidates = query(document,GEMINI_HISTORY + ', chat-window, chat-window-content, share-viewer');
      const visible = candidates.filter(rendered);
      const withTurns = visible.find(node => node.matches(GEMINI_HISTORY + ', share-viewer') && node.querySelector('user-query,model-response,response-container')) ||
        visible.find(node => node.querySelector('user-query,model-response,response-container'));
      if (withTurns) return withTurns;
      if (visible.length) return visible[0];
    }
    const mains = query(document, 'main, [role="main"]');
    const visible = mains.filter(rendered);
    // Prefer the main containing actual turns, rather than a project/work canvas.
    const selector = ROLE_MARKERS.map(rule => rule.selector).join(',');
    let best = null, max = 0;
    for (const main of visible) {
      const hits = main.querySelectorAll(selector).length;
      if (hits > max) { best = main; max = hits; }
    }
    return best || visible[0] || document.body;
  }
  // Read the same painted message subtree for search, previews and Markdown. Some
  // sites give the screen reader a separate label and mark the visible text aria-hidden.
  function readingTree(element,role) {
    const origins = new WeakMap();
    return {...readBody(element,role,origins), origins};
  }
  function readBody(element, role, origins = null) {
    const bodySelector = role === 'user' ? USER_BODY : ASSISTANT_BODY;
    const skip = TEXT_SKIP + ',' + (role === 'user' ? USER_CONTEXT : ASSISTANT_CONTEXT);
    let composed = false, includeVisualCopy = false;
    function copy(node, inBody) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = copyDocument.createTextNode(node.nodeValue);
        origins?.set(text,node);
        return text;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches(skip)) return null;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.contentVisibility === 'hidden') return null;
      const marked = node.matches(bodySelector);
      const citation = role === 'assistant' && (node.closest(CITATION) || node.querySelector(CITATION));
      const replyControl = role === 'assistant' && (citation || node.querySelector('a[href],img:not([aria-hidden="true"]),pre,table,[data-response-body]') || marked);
      if (node.matches('button,[role="button"]') && !replyControl && !(role === 'user' && (marked || node.querySelector(USER_BODY) ||
          (inBody && node.matches('[role="button"]:not(button):not([aria-label]):not([title])'))))) return null;
      if (node.getAttribute('aria-hidden') === 'true' && !(includeVisualCopy || inBody || marked || node.querySelector(bodySelector))) return null;
      // ChatGPT renders code in a virtual, editable CodeMirror view. Read the
      // reply's own copy payload once, never the editor or its unsaved changes.
      if (role === 'assistant' && node.matches('[data-code-block="true"],[data-markdown-copy="code-block"]')) {
        const owner = node.closest('[data-chatgpt-copy-code]');
        const source = owner && element.contains(owner) && owner.getAttribute('data-chatgpt-copy-code');
        if (source) {
          const pre = copyDocument.createElement('pre'), code = copyDocument.createElement('code');
          const language = node.getAttribute('data-language') || '';
          if (/^[\w+-]{1,40}$/.test(language)) code.className = 'language-' + language;
          code.textContent = source;
          pre.append(code); origins?.set(pre,node);
          return pre;
        }
      }
      if (role === 'assistant' && node.matches('code-block .code-block-decoration') &&
          node.closest('code-block')?.querySelector('pre code')) return null;
      if (node.localName === 'svg') {
        if (role !== 'assistant' || node.getAttribute('aria-hidden') === 'true') return null;
        const image = diagramImage(node);
        if (image) origins?.set(image,node);
        return image;
      }
      const result = copyDocument.importNode(node, false);
      origins?.set(result,node);
      for (const name of ['data-gtn-image','data-gtn-source','data-gtn-math','data-gtn-pre-wrap']) result.removeAttribute(name);
      if (style.whiteSpace.startsWith('pre') || style.whiteSpace === 'break-spaces') result.setAttribute('data-gtn-pre-wrap','');
      if (node.matches('img,canvas')) {
        result.setAttribute('data-gtn-image', imageSource(node));
        if (node.localName === 'img') result.setAttribute('data-gtn-source',webURL(node.currentSrc || node.getAttribute('src')));
      }
      if (node.matches('.katex,.katex-display,math,[data-math],[data-formula],mjx-container')) {
        const math = node.matches('math') ? node : node.querySelector('math');
        const formula = node.getAttribute('data-math') || node.getAttribute('data-formula') ||
          node.querySelector('annotation[encoding="application/x-tex"]')?.textContent || node.getAttribute('alttext') || node.getAttribute('aria-label') ||
          (math && mathText(math));
        if (formula) {
          result.setAttribute('data-gtn-math',node.matches('.katex-display,.math-block,[display="block"],[display="true"]') ? 'block' : 'inline');
          result.textContent = formula;
          return result;
        }
      }
      let children = node.childNodes;
      if (node.shadowRoot) { composed = true; children = node.shadowRoot.childNodes; }
      if (node.localName === 'slot') {
        const assigned = node.assignedNodes({flatten:true});
        if (assigned.length) children = assigned;
      }
      for (const child of children) {
        const kept = copy(child, inBody || marked);
        if (kept) result.appendChild(kept);
      }
      if (citation && !result.textContent.trim()) result.textContent = node.getAttribute('aria-label') || node.title || '';
      return result;
    }
    let tree = copy(element, false);
    if (!tree) return {nodes:[], composed};
    if (!C.normalizeText(tree.textContent) && element.querySelector('[aria-hidden="true"]')) {
      includeVisualCopy = true;
      tree = copy(element, false);
    }
    // Take all independent body blocks. An empty shell before a populated
    // sibling must never decide the result for a whole message.
    // The assistant's Markdown is often only one block between sources, figures
    // and a closing paragraph. The role-owned subtree keeps their document order.
    for (const selector of role === 'user' ? [USER_TEXT, bodySelector] : []) {
      const nodes = tree.matches(selector) ? [tree] : query(tree,selector).filter(node => !node.parentElement?.closest(selector));
      if (nodes.some(node => C.normalizeText(node.textContent))) return {nodes, composed};
    }
    if (role === 'user' && platform() === 'gemini' && !C.normalizeText(tree.textContent)) {
      // Some layouts leave only Gemini's explicit screen-reader copy during hydration.
      const label = query(element,'.screen-reader-user-query-label').find(node => !node.closest('[hidden],[inert],' + USER_CONTEXT));
      const match = C.normalizeText(label?.textContent).match(/^(?:You said\b|[你您][说說]|Vous avez dit\b|Du hast gesagt\b|Has dicho\b)\s*[:：]?\s*(.+)$/iu);
      if (match?.[1].trim() && !/^[:：.\s…]+$/.test(match[1])) {
        tree.textContent = match[1].trim();
        return {nodes:[tree], composed, abbreviated:/…$|\.\.\.$/.test(tree.textContent)};
      }
    }
    return {nodes:[tree], composed};
  }
  /** Extract text without action buttons, hidden tooltips, scripts or editable drafts. */
  function cleanText(element, role, language = 'auto') {
    // Prompt markup can change without changing textContent (for example an
    // attachment placeholder being replaced by the actual message body).
    const raw = (role === 'user' ? element.innerHTML : element.textContent) || '';
    const previous = cache.get(element);
    // An image-only answer is complete content. Rebuilding its encoded
    // Markdown on every scroll can cost more than reading the entire thread.
    // Pending shells and live canvas/shadow content still need a fresh read.
    if (previous && (!previous.placeholder || previous.staticMedia) && !previous.composed &&
        previous.role === role && previous.raw === raw && previous.language === language) return previous.text;
    const {nodes, composed, abbreviated} = readBody(element, role);
    const markdown = abbreviated ? '' : markdownFor(nodes, language);
    const tableSpans = nodes.flatMap(node => [...(node.matches('table') ? [node] : []),...node.querySelectorAll('table')])
      .map(table => !!table.querySelector('[colspan]:not([colspan="1"]),[rowspan]:not([rowspan="1"])'));
    let text = C.normalizeText(nodes.map(copy => {
      // Do not merge neighboring block text into a single unsearchable word.
      copy.querySelectorAll('p, div, li, pre, h1, h2, h3, h4, h5, h6, tr, th, td, br, figure, figcaption, caption').forEach(node => {
        node.prepend(document.createTextNode(' ')); node.append(document.createTextNode(' '));
      });
      return copy.textContent;
    }).join(' ')), placeholder = null;
    if (!text) {
      const media = nodes.flatMap(node => node.matches('img,audio,video,canvas') ? [node] : query(node,'img,audio,video,canvas'));
      const descriptions = media.map(node => C.normalizeText(node.getAttribute('alt'))).filter(Boolean);
      if (descriptions.length) { placeholder={key:'[图片]',detail:descriptions.join(' / ')}; text = '[图片] ' + placeholder.detail; }
      else if (media.length) { placeholder={key:'[图片、音频或其他非文本消息]',detail:''}; text = placeholder.key; }
      else { placeholder={key:'[非文本消息或内容尚未呈现]',detail:'',pending:!element.querySelector(FILE_CARD)}; text = placeholder.key; }
    }
    // Cap unusually large generated blocks in the in-memory search index.
    const truncated = text.length > 120000;
    if (truncated) text = text.slice(0, 120000) + ' … [索引已截断]';
    const staticMedia = !!placeholder && placeholder.pending === undefined && !element.querySelector('canvas');
    cache.set(element, {raw, role, text, markdown, tableSpans, placeholder, staticMedia, composed, language, truncated:truncated || abbreviated === true});
    return text;
  }
  /** Resolve live headings on demand; the memory index only stores plain metadata. */
  function outlineNodes(content) {
    if (!content?.isConnected) return [];
    return query(content, 'h1,h2,h3,h4,h5,h6').filter(node =>
      !node.closest('pre,code,button,[role="button"],' + TEXT_SKIP + ',' + ASSISTANT_CONTEXT) && rendered(node) && C.normalizeText(node.textContent)).slice(0,64);
  }
  function markdownFor(nodes, language) {
    const escape = text => String(text).replace(/([\\`*_[\]<>])/g, '\\$1');
    const fence = (text,minimum = 3) => {
      let size = minimum; for (const match of text.matchAll(/`+/g)) size = Math.max(size,match[0].length + 1);
      return '`'.repeat(size);
    };
    const destination = url => '<' + url.replace(/[<>\s]/gu, encodeURIComponent) + '>';
    function codeText(node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
      if (node.localName === 'br') return '\n';
      return Array.from(node.childNodes).map((child, i) =>
        (i && child.nodeType === Node.ELEMENT_NODE && child.matches('div,p') ? '\n' : '') + codeText(child)).join('');
    }
    function walk(node, depth = 0) {
      if (node.nodeType === Node.TEXT_NODE) {
        const preserve = node.parentElement?.hasAttribute('data-gtn-pre-wrap');
        return escape(preserve ? node.nodeValue : node.nodeValue.replace(/\s+/gu, ' '));
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const tag = node.tagName.toLowerCase();
      if (tag === 'pre') {
        const text = codeText(node).replace(/\r\n/g,'\n'), ticks = fence(text);
        const language = (node.querySelector('code')?.className || node.className || '').match(/(?:^|\s)language-([\w+-]+)/)?.[1] || '';
        return '\n\n' + ticks + language + '\n' + text + (text.endsWith('\n') ? '' : '\n') + ticks + '\n\n';
      }
      if (node.hasAttribute('data-gtn-math')) {
        return node.getAttribute('data-gtn-math') === 'block' ? '\n\n$$\n' + node.textContent + '\n$$\n\n' : '$' + node.textContent + '$';
      }
      if (tag === 'code') {
        const text = node.textContent, ticks = fence(text,1);
        const pad = /^`|`$|^ .* $/s.test(text) ? ' ' : '';
        return ticks + pad + text + pad + ticks;
      }
      if (tag === 'img' || tag === 'canvas') {
        const alt = escape(node.getAttribute('alt') || node.getAttribute('aria-label') || node.textContent.trim() || root.GTNextI18n?.t('图片',{},language) || '图片');
        const url = node.getAttribute('data-gtn-image'), source = node.getAttribute('data-gtn-source');
        if (!url) return '[' + alt + ']';
        const image = '![' + alt + '](' + destination(url) + ')';
        return source && source !== url && !node.closest('a[href]') ? '[' + image + '](' + destination(source) + ')' : image;
      }
      if (tag === 'audio' || tag === 'video') {
        const label = escape(node.getAttribute('aria-label') || node.title || node.textContent.trim() || tag);
        const source = webURL(node.getAttribute('src') || node.querySelector('source')?.getAttribute('src'));
        return source ? '[' + label + '](' + destination(source) + ')' : label;
      }
      if (tag === 'br') return '\n';
      if (tag === 'hr') return '\n\n---\n\n';
      if (tag === 'ul' || tag === 'ol') {
        const start = Number(node.getAttribute('start')) || 1;
        const lines = Array.from(node.children).filter(n => n.tagName === 'LI').map((li,i) => {
          const body = Array.from(li.childNodes).map(n => walk(n, depth + 1)).join('').trim();
          return '  '.repeat(depth) + (tag === 'ol' ? (start + i) + '. ' : '- ') + body;
        });
        return '\n' + lines.join('\n') + '\n\n';
      }
      if (tag === 'table') {
        const rows = query(node, 'tr').filter(row => row.closest('table') === node).map(row =>
          Array.from(row.children).filter(c => /^(TH|TD)$/.test(c.tagName)).map(cell =>
            Array.from(cell.childNodes).map(n => walk(n, depth)).join('').trim().replace(/\n+/g,' ').replace(/\|/g,'\\|')));
        const caption = Array.from(node.caption?.childNodes || []).map(n => walk(n,depth)).join('').trim();
        if (!rows.length) return caption;
        const width = rows.reduce((max,row) => Math.max(max,row.length),0);
        const line = row => '| ' + Array.from({length:width},(_,i) => row[i] || '').join(' | ') + ' |';
        return '\n\n' + (caption ? caption + '\n\n' : '') + [line(rows[0]),line(Array(width).fill('---')),...rows.slice(1).map(line)].join('\n') + '\n\n';
      }
      const text = Array.from(node.childNodes).map(n => walk(n, depth)).join('');
      if (/^h[1-6]$/.test(tag)) return '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + text.trim() + '\n\n';
      if (tag === 'strong' || tag === 'b') return '**' + text.trim() + '**';
      if (tag === 'em' || tag === 'i') return '*' + text.trim() + '*';
      if (tag === 'del' || tag === 's') return '~~' + text.trim() + '~~';
      if (tag === 'blockquote') return '\n\n' + text.trim().split('\n').map(line => '> ' + line).join('\n') + '\n\n';
      if (tag === 'a' || node.matches(CITATION)) {
        const url = webURL(node.getAttribute('href') || node.getAttribute('data-url') || node.getAttribute('data-source-url'));
        if (url) return '[' + (text.trim() || escape(node.getAttribute('aria-label') || node.title || url)) + '](' + destination(url) + ')';
      }
      return ['p','div','section','article','figure','figcaption','summary','dt','dd','aside','footer'].includes(tag) ? '\n\n' + text.trim() + '\n\n' : text;
    }
    const markdown = nodes.map(node => walk(node)).join('\n\n');
    const lines = [], source = markdown.trim().split('\n');
    let codeFence = 0, mathBlock = false, blank = false;
    for (const line of source) {
      const ticks = line.match(/^(`{3,})(.*)$/);
      if (codeFence) {
        lines.push(line);
        if (ticks && ticks[1].length >= codeFence && !ticks[2].trim()) codeFence = 0;
        blank = false; continue;
      }
      if (ticks) { codeFence = ticks[1].length; lines.push(line); blank = false; continue; }
      if (line.trim() === '$$') { mathBlock = !mathBlock; lines.push(line); blank = false; continue; }
      if (!line.trim() && !mathBlock) { if (!blank) lines.push(''); blank = true; }
      else { lines.push(line); blank = false; }
    }
    return lines.join('\n').trim();
  }
  function toMarkdown(content, language = 'auto', role) {
    if (!content?.isConnected) return '';
    cleanText(content, role, language);
    return cache.get(content)?.markdown || '';
  }
  function messageIds(element, target, content = element) {
    const ids = new Set(), selector = '[data-message-id], [data-chatgpt-selection-message-id], [data-chatgpt-search-message-ids]';
    const nodes = [element, content, ...query(content,selector).filter(node => !node.closest(USER_CONTEXT))];
    const outer = element.closest('[data-chatgpt-search-unit-key]'); if (outer) nodes.push(outer);
    if (target && target !== element && !target.querySelector('[data-turn="user"] [data-turn="assistant"]')) {
      // Only attributes on the outer wrapper, never unrelated descendants.
      nodes.push(target);
    }
    for (const node of nodes) for (const attr of ['data-message-id', 'data-chatgpt-selection-message-id', 'data-chatgpt-search-message-ids']) {
      for (const id of (node.getAttribute(attr) || '').split(/\s+/)) if (id && id.length <= 256) ids.add(id);
    }
    return [...ids];
  }
  function positionalHint(element, target) {
    const values = [element, target].filter(Boolean).flatMap(node => ['data-content-search-unit-key', 'data-chatgpt-search-unit-key', 'data-turn-key', 'data-testid'].map(a => node.getAttribute(a) || ''));
    for (const value of values) {
      const match = value.match(/fallback-turn-(\d+)(?::(\d+))?/i) || value.match(/conversation-turn-(\d+)/);
      if (match) return Number(match[1]) * 1000 + Number(match[2] || 0);
    }
    return null;
  }
  function navigationMeta(element, target) {
    const nodes = [...new Set([element,target,element.closest('[data-turn-key]'),element.closest('[data-index],[data-item-index],[data-virtual-index]')].filter(Boolean))];
    const keys = [];
    let index = null;
    for (const node of nodes) {
      for (const attr of ['data-turn-key','data-content-search-unit-key','data-chatgpt-search-unit-key','data-item-key']) {
        const value=node.getAttribute(attr); if (value) keys.push(value);
      }
      for (const attr of ['data-index','data-item-index','data-virtual-index']) {
        const value=node.getAttribute(attr); if (value !== null && /^\d+$/.test(value) && Number(value)<100000) index=Number(value);
      }
    }
    return {navigationKeys:[...new Set(keys)],virtualIndex:index};
  }
  function nativeIdentity(element, target, role, ids) {
    if (platform() === 'gemini') {
      const turn = element.closest('.conversation-container[id]');
      if (turn?.id) return 'gemini-turn:' + turn.id + ':' + role;
      const explicit = element.getAttribute('data-message-id') || element.getAttribute('data-response-id');
      if (explicit) return 'gemini-message:' + explicit + ':' + role;
      if (role === 'assistant') {
        const content = element.querySelector('message-content[id^="message-content-id-"], [id^="model-response-message-content"]');
        if (content?.id) return 'gemini-response:' + content.id + ':' + role;
      }
      // user-query-content-N is only a local ordinal, never a persistent ID.
      return '';
    }
    if (ids.length) return 'message:' + ids[0] + ':' + role;
    const unit = element.getAttribute('data-content-search-unit-key') || element.getAttribute('data-chatgpt-search-unit-key');
    if (unit) return 'unit:' + unit + ':' + role;
    const turnKey = target.getAttribute('data-turn-key');
    if (turnKey) return 'turn:' + turnKey + ':' + role;
    // conversation-turn-N is positional and changes when history is prepended. Do NOT persist it.
    return '';
  }

  // A display:contents wrapper owns the message but has no screen position.
  // Keep its identity and full text, measuring a painted descendant instead.
  function positionTarget(wrapper, marker, bodySelector) {
    if (wrapper.getBoundingClientRect().height > 1) return wrapper;
    const usable = node => rendered(node) && node.getBoundingClientRect().height > 1 &&
      !node.closest(TEXT_SKIP + ',' + ASSISTANT_CONTEXT + ',' + USER_CONTEXT);
    if (marker !== wrapper && usable(marker)) return marker;
    return query(wrapper,bodySelector).find(usable) || Array.from(wrapper.children).find(usable) || wrapper;
  }
  function collect(settings = C.DEFAULTS) {
    const scope = chooseScope();
    if (!scope) return {items: [], diagnostics: {adapter: 'empty', counts: {}, errors: []}, scope: null};
    const rules = [...(platform() === 'gemini' ? GEMINI_MARKERS : ROLE_MARKERS)];
    if (settings.customUserSelector) rules.unshift({name: 'custom-user', role: 'user', selector: settings.customUserSelector, priority: 200});
    if (settings.customAssistantSelector) rules.unshift({name: 'custom-assistant', role: 'assistant', selector: settings.customAssistantSelector, priority: 200});
    const counts = {}, errors = [], candidates = [];
    for (const rule of rules) {
      const error = validateSelector(rule.selector,settings.language);
      if (error) { errors.push(rule.name + ': ' + error); counts[rule.name] = 0; continue; }
      // Custom selectors may intentionally point outside <main>. Still exclude composer/navigation.
      const nodes = query(rule.name.startsWith('custom-') ? document.body : scope, rule.selector)
        .filter(node => rendered(node) && !node.closest(USER_CONTEXT + ',' + ASSISTANT_CONTEXT));
      counts[rule.name] = nodes.length;
      for (const node of nodes) {
        if (rule.role === 'assistant' && node.closest(ROLE_TURN.user + ',[data-message-author-role="user"],[data-user-message-bubble]')) continue;
        const turn = node.closest('[data-turn-key], [data-testid^="conversation-turn-"]');
        const owner = node.closest(ROLE_TURN[rule.role]) || node.closest('[data-message-author-role="' + rule.role + '"]') ||
          (rule.role === 'assistant' && turn && !turn.querySelector(CHATGPT_PROMPT) ? turn : node);
        candidates.push({...rule, node, owner});
      }
    }
    // Resolve explicit role markers nested in wrappers, never infer role by alternating position.
    candidates.sort((a, b) => b.priority - a.priority);
    const accepted = [];
    for (const candidate of candidates) {
      const overlapping = accepted.find(entry => (entry.role === candidate.role && entry.owner === candidate.owner) ||
        entry.node === candidate.node || entry.node.contains(candidate.node) || candidate.node.contains(entry.node));
      if (overlapping) continue;
      accepted.push(candidate);
    }
    accepted.sort((a, b) => (a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1);
    const occurrences = new Map(), nativeOccurrences = new Map(), roleCounts = {user: 0, assistant: 0};
    const items = accepted.map((entry, index) => {
      const outer = entry.node.closest(TURN_SELECTOR);
      // Some [data-turn-key] wrappers contain BOTH user and assistant: don't scroll both to the same outer node.
      const otherRole = accepted.some(other => other !== entry && other.role !== entry.role && outer?.contains(other.node));
      const target = outer && !otherRole ? outer : entry.node;
      const bodySelector = entry.role === 'user' ? USER_BODY : ASSISTANT_BODY;
      const owner = target !== entry.node && (entry.role === 'assistant' || (entry.owner === entry.node && target.querySelector(bodySelector))) ? target : entry.owner;
      const content = owner !== entry.node && !accepted.some(other => other !== entry && owner.contains(other.node)) ? owner : entry.node;
      const text = cleanText(content, entry.role, settings.language);
      const placeholder = cache.get(content)?.placeholder || null;
      const outline = entry.role === 'assistant' ? outlineNodes(content).map((node,index) =>
        ({index, level:Number(node.tagName[1]), text:C.excerpt(node.textContent,160)})) : [];
      const ids = messageIds(entry.node, target, content);
      const native = nativeIdentity(entry.node, target, entry.role, ids);
      const fingerprint = entry.role + ':' + C.hash(text);
      let key;
      if (native) {
        const count = (nativeOccurrences.get(native) || 0) + 1;
        nativeOccurrences.set(native, count);
        key = native + (count > 1 ? ':duplicate-' + count : '');
      } else {
        const count = (occurrences.get(fingerprint) || 0) + 1;
        occurrences.set(fingerprint, count);
        key = 'text:' + fingerprint + ':' + count;
      }
      roleCounts[entry.role]++;
      const unit = entry.node.getAttribute('data-content-search-unit-key') || entry.node.getAttribute('data-chatgpt-search-unit-key');
      return {key, role: entry.role, ordinal: index + 1, roleOrdinal: roleCounts[entry.role], text, outline, placeholder,
        markdown:cache.get(content)?.markdown || '', tableSpans:cache.get(content)?.tableSpans || [], truncated:cache.get(content)?.truncated || false,
        preview: C.excerpt(text, 110), target:positionTarget(target,entry.node,bodySelector), content, source: entry.name, native: !!native,
        ...navigationMeta(entry.node, target), messageIds: ids, orderHint: positionalHint(entry.node, target),
        aliases: [unit ? 'unit:' + unit + ':' + entry.role : '',
          target.getAttribute('data-turn-key') ? 'turn:' + target.getAttribute('data-turn-key') + ':' + entry.role : ''].filter(Boolean),
        signature: key + ':' + C.hash(text + '|' + outline.map(h => h.level + ':' + h.text).join('|'))};
    });
    let adapter = '未识别';
    if (accepted.some(entry => entry.name.startsWith('gemini-'))) adapter = 'Gemini';
    else if (accepted.some(entry => entry.name.startsWith('chat-work'))) adapter = 'Chat/Work';
    else if (accepted.some(entry => entry.name.startsWith('data-turn'))) adapter = 'data-turn';
    else if (accepted.some(entry => entry.name.startsWith('legacy'))) adapter = 'legacy';
    else if (items.length) adapter = 'fallback/custom';
    if (accepted.some(entry => entry.name.startsWith('custom-'))) adapter += ' + custom';
    return {items, scope, diagnostics: {adapter, counts, errors, users: roleCounts.user, assistants: roleCounts.assistant,
      stableIdentities: items.filter(item => item.native).length, textFallbacks: items.filter(item => !item.native).length}};
  }
  function findScrollParent(element) {
    let parent = element?.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const style = getComputedStyle(parent);
      if (/(auto|scroll|overlay)/.test(style.overflowY) && (parent.scrollHeight > parent.clientHeight + 4 || (platform() === 'gemini' && parent.matches(GEMINI_HISTORY) && parent.clientHeight > 0))) return parent;
      parent = parent.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }
  function isDocumentScroller(element) { return element === document.scrollingElement || element === document.documentElement || element === document.body; }
  function scrollTop(element) { return isDocumentScroller(element) ? window.scrollY : element.scrollTop; }
  function viewportTop(element) { return isDocumentScroller(element) ? 0 : element.getBoundingClientRect().top + element.clientTop; }
  function findConversationScroller() {
    const main = chooseScope();
    if (platform() === 'gemini') {
      const histories = [main,...query(document,GEMINI_HISTORY)].filter(Boolean);
      const history = histories.find(node => node.matches(GEMINI_HISTORY) && rendered(node) && /(auto|scroll|overlay)/.test(getComputedStyle(node).overflowY));
      if (history) return history;
    }
    // Ignore hidden branches and placeholder turns outside the live list.
    // Older pages may only have role/bubble markers, without turn wrappers.
    const first = query(main || document, CHATGPT_TURNS + ', ' + CHATGPT_PROMPT + ', ' + CHATGPT_REPLY).find(rendered);
    if (first) {
      const root = findScrollParent(first);
      if (!isDocumentScroller(root)) return root;
    }
    const marked = main?.closest('[data-scroll-root]');
    if (marked) return marked;
    for (const node of query(main || document, '[data-scroll-root], [data-app-action-timeline-scroll]')) {
      if (node.scrollHeight > node.clientHeight + 4) return node;
    }
    return findScrollParent(first || main);
  }
  function chatGPTRefreshView(indexedTarget) {
    const indexedRoot = indexedTarget?.closest(CHATGPT_SCROLL);
    const root = indexedRoot && rendered(indexedRoot) ? indexedRoot : query(document, CHATGPT_SCROLL).find(rendered);
    if (!root || !root.clientHeight) return null;

    // ChatGPT can mount its thread and task status before it exposes any indexable message.
    const main = root.closest('main, [role="main"]') || root;
    const control = root.querySelector(CHATGPT_TAIL) || main.querySelector(CHATGPT_TAIL);
    const composer = main.querySelector('form:has(#prompt-textarea), form:has(' + CHATGPT_STOP + ')');
    const stop = composer?.querySelector(CHATGPT_STOP) || main.querySelector(CHATGPT_STOP);
    const generating = !!stop && stop.checkVisibility({visibilityProperty: true}) &&
      !stop.closest('[hidden], [aria-hidden="true"], [inert]');
    const last = query(root, CHATGPT_TURNS).findLast(rendered);
    const turn = last?.closest(TURN_SELECTOR) || last;
    const hasHeight = node => rendered(node) && node.getBoundingClientRect().height > 2;
    const belongsToTail = node => !turn || turn.contains(node) ||
      Boolean(turn.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
    const streaming = query(root, CHATGPT_STREAMING).findLast(node => belongsToTail(node) && rendered(node));
    const busy = query(root, CHATGPT_BUSY).findLast(node => belongsToTail(node) && hasHeight(node));
    if (!turn && !generating && !streaming && !busy) return null;

    const pending = generating || !!streaming || !!busy;
    const status = busy || (pending && query(root, '[role="status"]').findLast(node => belongsToTail(node) && hasHeight(node)));
    const replyNodes = turn ? query(turn, CHATGPT_REPLY) : [];
    if (turn?.matches(CHATGPT_REPLY)) replyNodes.unshift(turn);
    const reply = replyNodes.findLast(hasHeight);
    const prompt = !status && !reply && query(root, CHATGPT_PROMPT).findLast(hasHeight);
    return {root, control, composer, turn, key: turn?.getAttribute('data-turn-key') || turn?.getAttribute('data-message-id'),
      anchor: status || reply || prompt || turn || streaming,
      pending, awaitingReply: replyNodes.length > 0 && !reply, streaming: !!streaming};
  }
  function scrollBounds(element) {
    const maximum = Math.max(0, element.scrollHeight - element.clientHeight);
    const reverse = !isDocumentScroller(element) && getComputedStyle(element).flexDirection === 'column-reverse';
    return reverse ? {min: -maximum, max: 0} : {min: 0, max: maximum};
  }
  root.GTNextAdapter = Object.freeze({collect, validateSelector, cleanText, invalidateTextCache, readingTree, outlineNodes, toMarkdown, findScrollParent, isDocumentScroller, scrollTop, viewportTop, ROLE_MARKERS, GEMINI_MARKERS, TURN_SELECTOR, MESSAGE_SELECTOR, conversationScope:chooseScope, platform, findConversationScroller, scrollBounds, chatGPTRefreshView, messageIds});
})(globalThis);
