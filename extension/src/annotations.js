/* Manual bookmarks and passage notes. Only offset metadata and the user's
 * own note may be persisted. Never store quotes, conversation URLs or queries. */
(function (root) {
  'use strict';
  const C = root.GTNextCore, R = root.GTNextReadingCore, D = root.GTNextReadingDOM;
  const labels = {gold:'重要',green:'可用',red:'待核实'};
  const PREF = 'gtn:reader:';
  function mount(ctx) {
    const {el,on,button,shadow,t,get,cmd,showSheet,copy,openPanel,toast,jump,describe,findItem,invalidate,bookmarkKeys} = ctx;
    const temporary = new Map(), resolved = new Map(), identities = new Map();
    const float = cmd('annotate','标注',() => {
      if (!pending) return;
      const selection = pending;
      pending = null; float.hidden = true;
      openPanel(true); ctx.onOpen(); edit(selection);
    },'annotation-trigger');
    float.hidden = true; shadow.append(float);
    let revision = 0, pending = null, savedPoint = null, dirty = true, lastBranch = null, lastTarget = null;
    let selectionTimer = 0, checking = false, mounted = false;
    const persistent = () => get().scope.persistent && !chrome.extension?.inIncognitoContext;
    const stable = item => persistent() && !!item?.native && !/:duplicate-\d+$/.test(item.key) &&
      !item.key.startsWith('text:') && !item.key.includes('fallback-turn-');
    const prefix = () => R.MARK+get().scope.key+':';
    const progressKey = () => R.PROGRESS+get().scope.key;
    const progressEnabled = () => get().data[PREF+'progress'] !== false;
    const selectionEnabled = () => get().data[PREF+'selection'] !== false;
    function progress() {
      if (!progressEnabled()) return null;
      const local = persistent() && get().data[progressKey()];
      return R.validProgress(savedPoint) ? savedPoint : R.validProgress(local) ? local : null;
    }
    function records() {
      const entries = [...temporary.entries()];
      if (persistent()) for (const [key,value] of Object.entries(get().data)) {
        if (key.startsWith(prefix()) && R.validMark(value) && !temporary.has(key)) entries.push([key,value]);
      }
      return entries.sort((a,b) => a[1].time-b[1].time);
    }
    function identify() {
      identities.clear();
      for (const item of get().items) for (const key of bookmarkKeys(item)) {
        const hash = C.hash(key), previous = identities.get(hash);
        if (previous === undefined || previous === item) identities.set(hash,item);
        else identities.set(hash,null);
      }
    }
    function itemFor(record) {
      const match = identities.get(record.item);
      return match && findItem(match.key);
    }
    function locate(item,record,tree = D.map(item)) {
      if (!tree || C.hash(tree.text) !== record.text || record.end > tree.text.length) return null;
      const range = tree.range(record.start,record.end);
      if (!range) return null;
      return {range,excerpt:tree.text.slice(record.start,record.end)};
    }
    function sync(branch) {
      const previous = progress();
      const mountedNow = previous && itemFor(previous)?.content;
      if (!dirty && lastBranch === branch && mountedNow === lastTarget) return;
      dirty = false; lastBranch = branch; lastTarget = mountedNow;
      if (!get().enabled) return;
      const marks = records();
      if (!marks.length && !previous && !mounted) return;
      identify();
      mounted = !!(marks.length || previous);
      const ranges = {gold:[],green:[],red:[]}, trees = new Map();
      resolved.clear();
      for (const [id,record] of marks) {
        const item = itemFor(record);
        if (item?.content?.isConnected && !trees.has(item.key)) trees.set(item.key,D.map(item));
        const point = item && locate(item,record,trees.get(item.key) || null);
        const excerpt = point?.excerpt || (item && C.hash(item.text) === record.text ? item.text.slice(record.start,record.end) : '');
        resolved.set(id,{item,excerpt,record,local:!temporary.has(id)});
        if (point) ranges[record.color].push(point.range);
      }
      for (const color of R.colors) D.paint(color,ranges[color]);
      revision++;
    }
    function hideFloat() {
      clearTimeout(selectionTimer);
      pending = null; float.hidden = true;
    }
    function selectionChanged() {
      hideFloat();
      if (!get().enabled || !selectionEnabled() || document.getSelection()?.isCollapsed) return;
      selectionTimer = setTimeout(capture,130);
    }
    function capture() {
      if (!ctx.valid() || !selectionEnabled() || checking) return;
      const selection = document.getSelection();
      if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return;
      const range = selection.getRangeAt(0), a = range.startContainer, b = range.endContainer;
      const parent = node => node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      const forbidden = 'textarea,input,button,[contenteditable="true"],[role="textbox"],[role="toolbar"],.cm-editor';
      if (parent(a)?.closest(forbidden) || parent(b)?.closest(forbidden)) return;
      const item = get().items.find(m => m.content?.isConnected && m.content.contains(a) && m.content.contains(b));
      if (!item || item.placeholder) return;
      const point = D.map(item)?.offsets(range);
      if (!point) return;
      const rect = range.getBoundingClientRect();
      if (rect.height <= 0 || rect.bottom < 0 || rect.top > innerHeight) return;
      pending = {key:item.key,excerpt:point.excerpt,record:{v:1,item:C.hash(item.key),text:point.text,
        start:point.start,end:point.end,note:'',color:'gold',time:Date.now()}};
      float.textContent = t('标注'); float.setAttribute('aria-label',t('标注选中文本')); float.title = t('标注选中文本');
      float.hidden = false;
      const width = float.offsetWidth, height = float.offsetHeight;
      float.style.left = C.clamp(Math.round(rect.right-width),8,Math.max(8,innerWidth-width-8))+'px';
      float.style.top = C.clamp(Math.round(rect.bottom+height+14 < innerHeight ? rect.bottom+7 : rect.top-height-7),8,Math.max(8,innerHeight-height-8))+'px';
    }
    on(document,'selectionchange',selectionChanged);
    on(document,'keydown',event => { if (event.key === 'Escape') hideFloat(); },true);
    // A keyboard selection can scroll its own end into view before the
    // debounced measurement runs. Invalidate only an already painted button.
    on(window,'scroll',event => {
      if (!float.hidden && !event.composedPath().includes(ctx.host)) hideFloat();
    },{capture:true,passive:true});
    on(window,'resize',hideFloat);
    on(float,'mousedown',event => event.preventDefault());
    function noteId() {
      const bytes = crypto.getRandomValues(new Uint32Array(2));
      return prefix()+[...bytes].map(n => n.toString(16).padStart(8,'0')).join('');
    }
    async function commit(id,record,local) {
      const route = get().route;
      if (local) {
        await chrome.storage.local.set({[id]:record});
        if (route !== get().route || !get().enabled) return;
        temporary.delete(id);
      } else {
        if (get().data[id]) await chrome.storage.local.remove(id);
        if (route !== get().route || !get().enabled) return;
        if (record) temporary.set(id,record); else temporary.delete(id);
      }
      dirty = true; invalidate();
    }
    function edit(entry) {
      const {id,record,excerpt} = entry;
      const item = findItem(entry.key || entry.item?.key), route = get().route;
      if (!item && !id) return;
      const {body,actions,close} = showSheet(t(id ? '编辑标注' : '标注选中文本'));
      const quote = el('blockquote','annotation-quote',excerpt || t('原文尚未加载或已变化。'));
      const colors = el('div','reading-line annotation-colors'), note = el('textarea','reading-note');
      let color = record.color;
      function paint() {
        for (const btn of colors.children) btn.setAttribute('aria-pressed',String(btn.dataset.color === color));
        quote.dataset.color = color;
      }
      for (const key of R.colors) {
        const btn = cmd('color-'+key,labels[key],() => { color = key; paint(); });
        btn.dataset.color = key; colors.append(btn);
      }
      note.maxLength = 1000; note.value = record.note; note.placeholder = t('写下批注（可选）'); note.setAttribute('aria-label',note.placeholder);
      note.autocomplete = 'off'; note.spellcheck = false;
      const label = el('label','reading-check'), keep = el('input');
      keep.type = 'checkbox'; keep.dataset.action = 'keep-local';
      keep.checked = !!entry.local;
      keep.disabled = !entry.local && !stable(item);
      label.append(keep,t('保存到本机'));
      const privacy = el('p','reading-hint',t(keep.disabled ? '没有稳定标识，仅本页有效。' :
        '默认仅本页。勾选后保存定位信息、颜色和手写批注，不保存原文。'));
      body.append(quote,colors,note,label,privacy); paint();
      const save = cmd('save-note','保存标注',async node => {
        if (route !== get().route || !ctx.valid()) return;
        const now = findItem(item?.key);
        if (!id && !locate(now,record)) { toast('内容已变化，请重新选择。'); return; }
        if (entry.local && !get().data[id]) { close(); toast('内容已变化，请重新选择。'); return; }
        node.disabled = true;
        try {
          const value = {...record,color,note:note.value.trim(),time:Date.now()};
          if (now && !id) value.item = C.hash(now.key);
          await commit(id || noteId(),value,keep.checked);
          if (get().route === route && node.isConnected) {
            close(); toast(keep.checked ? '标注已保存到本机。' : '标注仅在本页有效。');
          }
        } catch { toast('本地保存失败，请检查存储空间。'); }
        finally { node.disabled = false; }
      },'reading-btn primary');
      if (id) {
        const remove = cmd('delete-note','删除',async node => {
          if (!node.dataset.confirm) {
            node.dataset.confirm = '1'; node.textContent = t('确认删除'); node.setAttribute('aria-label',node.textContent); return;
          }
          try { await commit(id,null,false); if (node.isConnected) close(); }
          catch { toast('本地保存失败，请检查存储空间。'); }
        },'reading-btn danger');
        actions.append(remove);
      }
      actions.append(save); note.focus({preventScroll:true});
    }
    function goToMark(id) {
      const current = resolved.get(id);
      if (!current?.item) { toast('原文尚未加载或已变化。'); return; }
      void jump(current.item.key,null,{
        resolve:item => locate(item,current.record)?.range,
        after:range => {
          if (range) { ctx.flash(range); toast('已定位到{name}',{name:t(labels[current.record.color])}); }
          else toast('原文位置已变化，已定位到消息。');
        }
      });
    }
    async function saveProgress() {
      if (!progressEnabled() || !ctx.valid()) return;
      const point = ctx.readingPoint(), item = point && findItem(point.key);
      if (!item) { toast('原文尚未加载或已变化。'); return; }
      const value = {v:1,item:C.hash(item.key),offset:Math.round(point.offset),time:Date.now()};
      const h = item.target?.getBoundingClientRect().height;
      if (h > 0) value.height = Math.round(h);
      const route = get().route, local = stable(item);
      try {
        if (local) await chrome.storage.local.set({[progressKey()]:value});
        if (route !== get().route) return;
        savedPoint = local ? null : value;
        dirty = true; invalidate();
        toast(local ? '已记住阅读位置，90 天内可继续。' : '阅读位置仅在本页有效。');
      } catch { toast('本地保存失败，请检查存储空间。'); }
    }
    function resume() {
      const record = progress();
      const item = record && itemFor(record);
      if (!item) { toast('阅读位置尚未加载或已变化。'); return; }
      void jump(item.key,null,{offset:record.offset,relativeHeight:record.height,after:() => toast('已继续上次阅读。')});
    }
    async function removeProgress() {
      if (persistent() && get().data[progressKey()]) {
        try { await chrome.storage.local.remove(progressKey()); }
        catch { toast('本地保存失败，请检查存储空间。'); return; }
      }
      savedPoint = null; dirty = true; invalidate();
    }
    function render(page) {
      const area = el('div','reading-context');
      if (progressEnabled()) {
        const point = progress(), item = point && itemFor(point);
        const line = el('div','reading-line');
        line.append(cmd('note-progress','读到这里',saveProgress,'reading-btn primary'));
        if (point) line.append(cmd('note-resume','继续阅读',resume),cmd('delete-progress','删除',removeProgress,'reading-link'));
        if (point) {
          area.append(line,el('div','reading-hint',item ? describe(item)+' · '+C.excerpt(ctx.itemText(item),65) :
            t('阅读位置尚未加载或已变化。')));
        } else {
          line.classList.add('note-position'); line.firstElementChild.title = t('手动记住当前位置，刷新后仍按原设置打开。');
          area.className = 'note-start'; area.append(line);
        }
      }
      const help = el('p','reading-hint',t(selectionEnabled() ?
        '在一条消息中选中文字，点击“标注”添加颜色和批注。' : '划词标注已关闭，可在扩展设置中开启。'));
      page.replaceChildren();
      if (area.childElementCount) page.append(area);
      if (!selectionEnabled() || !resolved.size) page.append(help);
      for (const [id,entry] of resolved) {
        const {item,excerpt,record,local} = entry;
        const card = el('article','annotation-card'); card.dataset.color = record.color;
        const meta = [t(labels[record.color]),item ? describe(item) : '',t(local ? '本机' : '仅本页')].filter(Boolean).join(' · ');
        const go = button('note-go',meta,null,'reading-card-link');
        go.append(el('span','reading-kicker',meta),el('span','annotation-excerpt',excerpt ?
          C.excerpt(excerpt,220) : t('原文尚未加载或已变化。')));
        go.addEventListener('click',() => goToMark(id));
        if (record.note) go.append(el('span','annotation-note',record.note));
        const actions = el('div','reading-line');
        const copyQuote = withPrompt => {
          ctx.scanNow(true);
          const fresh = resolved.get(id);
          if (!fresh?.excerpt) { toast('原文尚未加载或已变化。'); return; }
          const prompt = ctx.currentTurn(fresh.item)?.prompt;
          const source = withPrompt && prompt ? ctx.entriesFor([prompt])[0].body+'\n\n' : '';
          void copy(source+fresh.excerpt);
        };
        if (excerpt) {
          actions.append(cmd('copy-excerpt','复制摘录',() => copyQuote(false),'reading-link'));
          if (item?.role === 'assistant' && ctx.currentTurn(item)?.prompt) actions.append(cmd('copy-with-question','连同提问',() => copyQuote(true),'reading-link'));
        }
        actions.append(cmd('edit-note','编辑',() => edit({...entry,id}),'reading-link'));
        card.append(go,actions); page.append(card);
      }
    }
    function changed(changes) {
      if (!Object.keys(changes).some(key => key.startsWith(prefix()) || key === progressKey() || key.startsWith(PREF))) return false;
      dirty = true; revision++; hideFloat();
      if (changes[progressKey()]?.newValue) savedPoint = null;
      if (!progressEnabled()) savedPoint = null;
      return true;
    }
    function cleanup() {
      if (!persistent() || checking) return;
      const expired = Object.entries(get().data).filter(([key,value]) => key.startsWith(R.PROGRESS) &&
        value?.v === 1 && Number.isFinite(value.time) && Date.now()-value.time > R.MAX_AGE).map(([key]) => key);
      if (expired.length) {
        checking = true;
        chrome.storage.local.remove(expired).catch(() => {}).finally(() => { checking = false; });
      }
    }
    function suspend() {
      hideFloat();
      for (const color of R.colors) D.paint(color,[]);
      dirty = true;
    }
    function reset() {
      suspend(); temporary.clear(); resolved.clear(); identities.clear();
      savedPoint = lastBranch = lastTarget = null; revision++; mounted = false;
    }
    return {sync,render,changed,progress,progressEnabled,saveProgress,resume,cleanup,suspend,reset,
      version:() => revision,invalidateDOM:() => { if (mounted) dirty = true; }};
  }
  root.GTNextAnnotations = Object.freeze({mount});
})(globalThis);
