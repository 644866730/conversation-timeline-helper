'use strict';
(() => {
  const button = document.getElementById('print'), status = document.getElementById('status');
  const imageButton = document.getElementById('images'), externalImages = [];
  let language = GTNextI18n.resolve('auto');
  const t = (key,values) => GTNextI18n.t(key,values,language);
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function link(href, title) {
    let url;
    try { url = new URL(href); } catch { return el('span'); }
    if (!['http:','https:','mailto:'].includes(url.protocol)) return el('span');
    const a = el('a'); a.href = url.href; a.rel = 'noopener noreferrer'; a.target = '_blank';
    if (title) a.title = title;
    return a;
  }
  const tags = {paragraph:'p',blockquote:'blockquote',strong:'strong',em:'em',del:'del',br:'br',hr:'hr',list_item:'li'};
  // Keep the original TeX (including escapes and subscripts) out of Markdown's
  // emphasis/escape rules. Fenced and inline code still belong to the lexer.
  const math = new marked.Marked({extensions:[
    {name:'displayMath',level:'block',start:s => s.search(/\$\$|\\\[/),
      tokenizer(s) {
        const m = /^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])[ \t]*(?:\n|$)/.exec(s);
        if (m) return {type:'displayMath',raw:m[0],text:(m[1] || m[2]).trim()};
      }},
    {name:'inlineMath',level:'inline',start:s => s.search(/\$|\\\(/),
      tokenizer(s) {
        const m = /^(?:\$(?![\s$])((?:\\.|[^\\$\n])+?)\$(?!\d)|\\\((.+?)\\\))/.exec(s);
        if (m) return {type:'inlineMath',raw:m[0],text:m[1] || m[2]};
      }}
  ]});
  // Only lexer tokens enter the renderer. Page-provided HTML stays literal text.
  function append(parent, tokens) {
    for (const token of tokens || []) {
      let node;
      switch (token.type) {
        case 'def': case 'space': continue;
        case 'list':
          node = el(token.ordered ? 'ol' : 'ul');
          if (token.ordered && Number.isInteger(token.start)) node.start = token.start;
          append(node,token.items); break;
        case 'table': {
          node = el('table');
          const head = node.createTHead(), body = node.createTBody();
          const row = (section,cells,tag) => {
            const tr = section.insertRow();
            cells.forEach(cell => {const td = el(tag); append(td,cell.tokens); tr.append(td);});
          };
          row(head,token.header,'th'); token.rows.forEach(cells => row(body,cells,'td')); break;
        }
        case 'code': node = el('pre'); node.append(el('code',token.text)); break;
        case 'codespan': node = el('code',token.text); break;
        case 'displayMath': node = el('pre',token.text); break;
        case 'inlineMath': node = el('code',token.text); break;
        case 'heading': node = el('h' + token.depth); append(node,token.tokens); break;
        case 'link': node = link(token.href,token.title); append(node,token.tokens); break;
        case 'image': {
          const label = token.text || t('图片');
          if (/^data:image\/(?:(?:png|jpeg|gif|webp|avif);base64,|svg\+xml,)/i.test(token.href)) {
            node = el('img'); node.src = token.href; node.alt = label;
          } else {
            node = link(token.href,token.title); node.textContent = label;
            if (node.protocol === 'https:' || node.protocol === 'http:') externalImages.push({node,label});
          }
          break;
        }
        case 'checkbox': node = document.createTextNode(token.checked ? '☑ ' : '☐ '); break;
        default:
          if (tags[token.type]) node = el(tags[token.type]);
          else node = document.createDocumentFragment();
          if (token.tokens) append(node,token.tokens);
          else if (token.text !== undefined) node.append(document.createTextNode(token.text));
      }
      parent.append(node);
    }
  }
  function fail() {
    button.disabled = true;
    status.textContent = t('无法读取导出内容，请回到对话重新导出。');
  }
  async function ready() {
    await Promise.all([...document.images].map(img => img.decode().catch(() => {})));
    await document.fonts.ready;
    status.textContent = '';
    button.title = t('在打印窗口中选择“另存为 PDF”。');
    if (externalImages.length) {
      imageButton.hidden = false;
      imageButton.textContent = t('从原网址加载图片（{count}）',{count:externalImages.length});
    }
    button.disabled = false;
  }
  imageButton.addEventListener('click',async () => {
    imageButton.disabled = true; button.disabled = true;
    const loaded = await Promise.all(externalImages.map(async ({node,label}) => {
      const img = el('img'); img.alt = label; img.referrerPolicy = 'no-referrer';
      const ok = await new Promise(resolve => {
        const timer = setTimeout(() => {img.removeAttribute('src'); resolve(false);},15000);
        img.onload = () => {clearTimeout(timer); resolve(true);};
        img.onerror = () => {clearTimeout(timer); resolve(false);};
        img.src = node.href;
      });
      if (ok) node.replaceChildren(img);
      return ok;
    }));
    const failed = loaded.filter(ok => !ok).length;
    if (failed) status.textContent = t('有 {count} 张原图未能载入，已保留链接。',{count:failed});
    imageButton.hidden = true; button.disabled = false;
  });
  const source = /^#(\d+)\/([a-f0-9-]{36})$/.exec(location.hash);
  button.textContent = t('保存为 PDF'); status.textContent = t('正在准备 PDF…');
  if (!source) { fail(); return; }
  const port = chrome.tabs.connect(Number(source[1]),{name:source[2],frameId:0});
  let expected = 0, count = 0, heading = '', chunks = [], complete = false;
  function finishEntry() {
    if (!heading) return;
    const section = el('section'), label = el('h2',heading), body = el('div');
    section.className = 'message'; label.className = 'role'; body.className = 'body';
    const markdown = chunks.join('');
    try { append(body,math.lexer(markdown)); }
    catch { body.replaceChildren(el('pre',markdown)); }
    section.append(label,body); document.getElementById('messages').append(section);
    count++; chunks = []; heading = '';
  }
  port.onMessage.addListener(packet => {
    if (packet.meta) {
      const meta = packet.meta; expected = meta.count;
      language = GTNextI18n.resolve(meta.language); document.documentElement.lang = language;
      if (meta.theme === 'light' || meta.theme === 'dark') document.documentElement.dataset.theme = meta.theme;
      document.title = meta.filename; button.textContent = t('保存为 PDF'); status.textContent = t('正在准备 PDF…');
      document.getElementById('title').textContent = meta.title;
      document.getElementById('scope').textContent = meta.summary;
    } else if (typeof packet.heading === 'string') {
      finishEntry(); heading = packet.heading;
    } else if (typeof packet.chunk === 'string') chunks.push(packet.chunk);
    else if (packet.done) {
      finishEntry(); complete = count === expected && count > 0;
      port.disconnect(); if (complete) void ready(); else fail(); return;
    }
    port.postMessage('next');
  });
  port.onDisconnect.addListener(() => { void chrome.runtime.lastError; if (!complete) fail(); });
  button.addEventListener('click',() => window.print());
  port.postMessage('next');
})();
