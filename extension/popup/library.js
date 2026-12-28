/* Privileged extension page. All text is rendered literally. No background
 * crawling, cloud services, default transcript copies or wildcard links. */
(() => {
  'use strict';
  const C = GTNextCore, W = GTNextWorkspaceCore, I = GTNextI18n, $ = id => document.getElementById(id);
  const local = chrome.storage.local, dialog = $('modal'), fields = $('fields'), pageSize = 36;
  const from = /^#edit\/(\d+)\/(gtn:star:[0-9a-f]{16}:[0-9a-f]{16})\/([0-9a-f]{16})$/.exec(location.hash);
  if (location.hash) history.replaceState(null,'',location.pathname);
  const categories = [
    ['all','全部收藏','book'],['pinned','已置顶','pin'],['excerpt','离线摘录','file'],
    ['basic','待整理','folder'],['chatgpt','ChatGPT','link'],['gemini','Gemini','link']
  ];
  let settings = {...C.DEFAULTS}, list = [], page = 1, generation = 0, timer, submit, busy = false;
  const state = {query:'',category:'all',tag:'',scope:'',sort:'newest'};
  let modalOrigin = null;
  const t = (id,args) => I.t(id,args,settings.language);
  const fail = id => { throw new Error(id); };
  const changed = '收藏已在别处更改，请重新打开。';
  const invalid = '备份无效，未导入任何记录。';
  const sourceLost = '原文不可用或已变化，请从对话中重新选择。';
  const storageFail = '本地保存失败，请检查存储空间。';
  const messages = new Set([changed,sourceLost,storageFail,invalid,'最多 12 个标签，每个不超过 24 个字符。','备份超过 16 MB，请减少条目。']);
  const errorText = err => t(messages.has(err?.message) ? err.message : storageFail);
  function node(tag,cls='',text) {
    const n = document.createElement(tag); n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    use.setAttribute('href','#i-'+name); svg.setAttribute('aria-hidden','true'); svg.append(use); return svg;
  }
  function control(label,action,run,cls='',glyph) {
    const b = node('button',cls); b.type = 'button'; b.dataset.action = action;
    if (glyph) b.append(icon(glyph));
    if (!b.classList.contains('icon')) b.append(node('span','',label));
    b.setAttribute('aria-label',label); b.title = label;
    b.addEventListener('click',() => {
      if (!b.disabled) Promise.resolve().then(() => run(b)).catch(error => notify(errorText(error)));
    });
    return b;
  }
  function notify(text) {
    $('notice').textContent = text; $('notice').hidden = false; clearTimeout(timer);
    timer = setTimeout(() => { $('notice').hidden = true; },4800);
  }
  function translate() {
    document.documentElement.lang = I.resolve(settings.language);
    if (settings.theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = settings.theme;
    for (const n of document.querySelectorAll('[data-i18n]')) n.textContent = t(n.dataset.i18n);
    $('query').placeholder = t('搜索标题、标签或摘录');
    $('query').setAttribute('aria-label',$('query').placeholder);
    $('query').title = $('query').placeholder + ' · /';
    $('sort').setAttribute('aria-label',t('排序')); $('close').setAttribute('aria-label',t('关闭'));
    $('categories').setAttribute('aria-label',t('收藏中心'));
    for (const [id,label] of [['import','导入备份'],['export','导出备份']]) {
      $(id).title = t(label);
      $(id).setAttribute('aria-label',t(label));
    }
  }
  function setFilter(patch) { Object.assign(state,patch); page = 1; render(); }
  function tagButton(tag) {
    const active = state.tag.toLowerCase() === tag.toLowerCase();
    const button = control(tag,'filter-tag',() => setFilter({tag:active ? '' : tag}),'tag');
    button.setAttribute('aria-pressed',String(active)); return button;
  }
  function renderSide() {
    const nav = $('categories'), tags = new Map(), counts = {all:list.length,pinned:0,excerpt:0,basic:0,chatgpt:0,gemini:0};
    for (const {details:d,site} of list) {
      if (d.pinned) counts.pinned++;
      if (d.excerpt) counts.excerpt++;
      if (!d.title && !d.tags?.length && !d.url && !d.excerpt) counts.basic++;
      if (site) counts[site]++;
      for (const tag of d.tags || []) if (!tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(),tag);
    }
    nav.replaceChildren();
    for (const [id,label,glyph] of categories) {
      if (!counts[id] && ['chatgpt','gemini'].includes(id) && state.category !== id) continue;
      const button = control(t(label),'category-'+id,() => setFilter({category:id,tag:'',scope:''}),'',glyph);
      button.append(node('small','',counts[id])); button.setAttribute('aria-pressed',String(state.category === id));
      nav.append(button);
    }
    const bar = $('tags'); bar.replaceChildren();
    $('tag-section').hidden = !tags.size;
    for (const tag of [...tags.values()].sort((a,b) => a.localeCompare(b))) bar.append(tagButton(tag));
  }
  function highlight(pattern) {
    // Match only visible, plain text. Never parse an excerpt as HTML or a search
    // term as a regular expression. Bound markup even for a long repeated letter.
    if (!pattern) return;
    for (const field of $('cards').querySelectorAll('h3,.snippet,.tag span,.platform')) {
      const value = field.textContent;
      const parts = document.createDocumentFragment();
      let end = 0, count = 0;
      for (const hit of value.matchAll(pattern)) {
        parts.append(value.slice(end, hit.index),node('mark','',hit[0]));
        end = hit.index + hit[0].length;
        if (++count === 80) break;
      }
      if (!end) continue;
      parts.append(value.slice(end)); field.replaceChildren(parts);
    }
    for (const pre of $('cards').querySelectorAll('.snippet')) {
      const first = pre.querySelector('mark');
      if (!first || pre.scrollHeight <= pre.clientHeight) continue;
      const offset = first.getBoundingClientRect().top - pre.getBoundingClientRect().top;
      if (offset > pre.clientHeight - 24) pre.scrollTop = Math.max(0,offset - 32);
    }
  }
  function searchPattern(query) {
    const words = [...new Set(C.normalizeText(query).split(' ').filter(Boolean))].sort((a,b) => b.length-a.length);
    return words.length ? new RegExp(words.map(word => word.replace(/[.*+?^$()|{}[\]\\]/g,'\\$&')).join('|'),'giu') : null;
  }
  function render(resultsOnly = false) {
    // Replacing a category/tag list must not discard keyboard focus.
    const focused = document.activeElement;
    const nav = focused?.closest('#categories,#tags');
    if (!resultsOnly) renderSide();
    const matching = W.filter(list,state);
    const pages = Math.max(1,Math.ceil(matching.length/pageSize)); page = Math.min(page,pages);
    const name = t(categories.find(c => c[0] === state.category)[1]);
    const filtering = !!(state.query.trim() || state.tag || state.scope || state.category !== 'all');
    $('summary').parentElement.hidden = !filtering;
    $('summary').textContent = [state.category !== 'all' && name,state.tag && '#'+state.tag,state.scope && t('同一对话'),t('{count} 条',{count:matching.length})].filter(Boolean).join(' · ');
    $('reset').hidden = !filtering;
    $('export').disabled = !list.length;
    const cards = document.createDocumentFragment();
    for (const row of matching.slice((page-1)*pageSize,page*pageSize)) cards.append(card(row));
    if (!matching.length) {
      const empty = node('section','empty');
      const illustration = node('div','empty-art');
      illustration.setAttribute('aria-hidden','true');
      illustration.append(node('span'),node('span'),icon(list.length ? 'search' : 'book'));
      empty.append(illustration,node('h3','',t(list.length ? '没有匹配的收藏' : '还没有收藏')));
      if (!list.length) empty.append(node('p','',t('在消息目录里点星标，或从更多操作中选择“整理收藏”。')));
      cards.append(empty);
    }
    $('cards').replaceChildren(cards);
    if (matching.length) highlight(searchPattern(state.query));
    $('paging').hidden = pages <= 1; $('page').textContent = page+' / '+pages;
    $('prev').disabled = page === 1; $('next').disabled = page === pages;
    if (nav && !focused.isConnected) {
      const match = [...nav.querySelectorAll('button')].find(b => b.dataset.action === focused.dataset.action &&
        (b.dataset.action !== 'filter-tag' || b.textContent === focused.textContent));
      (match || $('query')).focus({preventScroll:true});
    } else if (focused && !focused.isConnected && !dialog.open) {
      // A filter activated from a card can remove its own trigger.
      const current = focused.closest('article');
      const action = focused.dataset.action;
      const replacement = current && [...$('cards').querySelectorAll('article')].find(card => card.dataset.id === current.dataset.id);
      const target = replacement && [...replacement.querySelectorAll('button')].find(b => b.dataset.action === action &&
        (action !== 'filter-tag' || b.textContent === focused.textContent));
      (target || $('query')).focus({preventScroll:true});
    }
  }
  function displayTitle(row) {
    if (row.details.title) return row.details.title;
    const time = new Date(row.saved.savedAt).toLocaleTimeString(I.resolve(settings.language),{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    return t('未命名收藏')+' · '+time;
  }
  function card(row) {
    const {key,saved,details:d,site,scope} = row;
    const article = node('article','card'), title = node('div','card-top'), meta = node('div','card-meta');
    const pin = control(t(d.pinned ? '取消置顶' : '置顶'),'pin',async btn => {
      btn.disabled = true;
      try {
        const details = {title:'',tags:[],...d,pinned:!d.pinned};
        await replace(row,W.record(key,{...saved,version:2,details}));
        $('cards').querySelector('[data-id="'+key+'"] [data-action="pin"]')?.focus({preventScroll:true});
      } finally { btn.disabled = false; }
    },'icon pin','pin');
    pin.setAttribute('aria-pressed',String(!!d.pinned));
    article.dataset.id = key;
    if (site) article.dataset.site = site;
    title.append(node('h3','',displayTitle(row)),pin);
    if (site) meta.append(node('span','platform',C.platformName(site)));
    const date = new Date(saved.savedAt);
    const time = node('time','',date.toLocaleDateString(I.resolve(settings.language),{year:'numeric',month:'short',day:'numeric'}));
    time.dateTime = date.toISOString(); time.title = date.toLocaleString(I.resolve(settings.language));
    const same = control(t('同一对话'),'scope',() => {
      if (state.scope === scope) setFilter({scope:''});
      else { $('query').value = ''; setFilter({scope,category:'all',tag:'',query:''}); }
    },'icon','conversation');
    same.setAttribute('aria-pressed',String(state.scope === scope));
    meta.append(time); article.append(title,meta);
    if (d.excerpt) {
      const pre = node('pre','snippet',d.excerpt); pre.tabIndex = 0; article.append(pre);
    }
    const foot = node('footer','card-foot'), tags = node('div','tag-list'), actions = node('div','card-actions');
    for (const tag of d.tags || []) tags.append(tagButton(tag));
    if (d.url) actions.append(control(t('回到原文'),'open-source',btn => locate(row,btn),'','link'));
    actions.append(same);
    if (d.excerpt) actions.append(control(t('复制摘录'),'copy',() => copyText(d.excerpt),'icon','copy'));
    actions.append(control(t('编辑'),'edit',() => editor(row),'icon','edit'),
      control(t('删除'),'delete',() => remove(row),'icon danger','delete'));
    foot.append(tags,actions); article.append(foot); return article;
  }
  async function reload() {
    const current = ++generation, data = await local.get(null);
    if (current !== generation) return;
    settings = C.settingsFromStorage(data); list = W.rows(data); translate(); render();
  }
  async function ensure(row) {
    const previous = (await local.get(row.key))[row.key];
    if (JSON.stringify(previous && W.record(row.key,previous)) !== JSON.stringify(row.saved)) fail(changed);
  }
  const lock = task => navigator.locks.request('timeline-library',task);
  async function replace(row,value) {
    await lock(async () => {
      await ensure(row);
      if (value) await local.set({[row.key]:value}); else await local.remove(row.key);
    });
    await reload();
  }
  async function locate(row,btn) {
    btn.disabled = true;
    try {
      await ensure(row);
      const url = W.address(row.key,row.details.url);
      if (!url) fail(sourceLost);
      const dest = await chrome.tabs.create({url,active:true});
      const deadline = Date.now()+15000;
      let status = 'loading';
      // A new document may not have its content script yet. Never put a
      // fingerprint into a web URL. Limit retries to this one user-created tab.
      while (status === 'loading') {
        const final = Date.now() >= deadline;
        try {
          const result = await chrome.tabs.sendMessage(dest.id,{type:'GTN_GO_STAR',key:row.key,final},{frameId:0});
          status = result?.state || 'loading';
        } catch { /* The new tab is still launching or closed. */ }
        if (final) break;
        if (status === 'loading') await new Promise(resolve => setTimeout(resolve,350));
      }
      if (!['located','cancelled'].includes(status)) notify(t(status === 'disabled' ? '请在高级与数据中打开本站开关。' : '收藏可能尚未加载或不在当前分支。'));
    } finally { btn.disabled = false; }
  }
  function show(title,action,run,danger=false) {
    const trigger = document.activeElement, card = trigger?.closest?.('article');
    modalOrigin = card ? {key:card.dataset.id,action:trigger.dataset.action,index:[...$('cards').children].indexOf(card)} : null;
    fields.replaceChildren(); $('warning').hidden = true; $('notice').hidden = true;
    $('modal-title').textContent = t(title); $('submit').textContent = t(action);
    $('submit').className = danger ? 'danger' : 'primary'; $('submit').disabled = false;
    submit = run; dialog.showModal(); fields.scrollTop = 0;
  }
  function close() { if (!busy) dialog.close(); }
  function warn(id) { $('warning').textContent = t(id); $('warning').hidden = false; }
  function field(key,label,value,max,tag='input',showLabel=true) {
    const box = node('label','field'), input = node(tag);
    if (showLabel) box.append(t(label)); else input.setAttribute('aria-label',t(label));
    input.id = key; input.maxLength = max; input.value = value || ''; input.autocomplete = 'off';
    box.append(input); fields.append(box); return input;
  }
  function check(key,label,value=false) {
    const box = node('label','choice'), input = node('input');
    input.type = 'checkbox'; input.checked = value; input.id = key;
    box.append(input,node('span','',t(label))); fields.append(box); return input;
  }
  function remove(row) {
    show('删除收藏','删除',async () => { await replace(row,null); notify(t('已删除')); },true);
    $('cancel').focus();
    fields.append(node('strong','',displayTitle(row)),
      node('p','subtle',t('取消收藏也会删除它的标题、标签、地址和摘录。继续吗？')));
  }
  async function copyText(value) {
    try { await navigator.clipboard.writeText(value); notify(t('已复制')); }
    catch {
      show('手动复制','关闭',() => {});
      fields.append(node('p','subtle',t('剪贴板不可用，请按 Ctrl/Cmd+C 复制。')));
      const input = node('textarea','manual'); input.readOnly = true; input.value = value;
      input.setAttribute('aria-label',t('手动复制')); fields.append(input); input.focus(); input.select();
    }
  }

  async function sourceInfo(source,excerpt=false) {
    try {
      const result = await chrome.tabs.sendMessage(source.tab,{type:'GTN_LIBRARY_SOURCE',
        key:source.key,stamp:source.stamp,excerpt},{frameId:0});
      if (result?.state === 'ready') return result;
    } catch { /* Tab may have closed, navigated or been reloaded. */ }
    fail(sourceLost);
  }
  function editor(row,source=null) {
    const {key,details:d} = row;
    let fetching = false;
    show('整理收藏','保存',async () => {
      if (fetching) fail(sourceLost);
      let labels;
      try { labels = W.tags(tagInput.value); }
      catch { fail('最多 12 个标签，每个不超过 24 个字符。'); }
      const details = {title:title.value.trim(),tags:labels,pinned:pin.checked};
      if (source) {
        const current = await sourceInfo(source);
        if (link.checked && !d.url && current.address !== source.address) fail(sourceLost);
      }
      if (link.checked && url) details.url = url;
      if (keep.checked && text.value.trim()) details.excerpt = text.value;
      const saved = W.record(key,{version:2,savedAt:row.saved?.savedAt || Date.now(),details});
      await replace(row,saved);
      if (source) setFilter({tag:'',scope:'',category:'all',query:$('query').value=''});
      notify(t('已保存'));
    });
    const title = field('edit-title','标题',d.title,W.LIMITS.title);
    const tagInput = field('edit-tags','标签',d.tags?.join(', '),420);
    tagInput.placeholder = t('用逗号分隔，最多 12 个标签');
    const pin = check('edit-pin','置顶',!!d.pinned);
    const url = d.url || source?.address;
    const link = check('edit-link','保存回跳地址',!!d.url);
    link.disabled = !url;
    const path = node('div','address',url || ''); fields.append(path);
    const keep = check('edit-excerpt','保存离线摘录',!!d.excerpt);
    keep.disabled = !source && !d.excerpt;
    const text = field('excerpt-text','离线摘录',d.excerpt,W.LIMITS.excerpt,'textarea',false);
    const limit = node('p','subtle'); fields.append(limit);
    function visibility() {
      path.hidden = !link.checked; text.parentElement.hidden = !keep.checked;
      limit.hidden = !keep.checked || !limit.textContent;
    }
    link.addEventListener('change',visibility);
    keep.addEventListener('change',async () => {
      if (keep.checked && !text.value && source) {
        fetching = true; keep.disabled = true; $('submit').disabled = true;
        try {
          const info = await sourceInfo(source,true);
          if (!info.excerpt) fail(sourceLost);
          text.value = info.excerpt;
          if (info.shortened) limit.textContent = t('摘录已截短，最多保留 4,000 个字符。');
        } catch {
          keep.checked = false; if (text.isConnected) warn(sourceLost);
        } finally {
          fetching = false; keep.disabled = false;
          if (text.isConnected) $('submit').disabled = false;
        }
      }
      visibility();
    });
    visibility();
    if (source || url || d.excerpt) fields.append(node('p','subtle',t('取消勾选并保存即可删除对应数据。删除原聊天不会清除本机副本。')));
    if (!source && (!url || !d.excerpt)) fields.append(node('p','subtle',t('要补充原文或地址，请回到该条消息的“整理收藏”。')));
    title.focus();
  }
  function exportFile() {
    const snapshot = list.slice(), matching = W.filter(list,state);
    show('导出备份','导出备份',async () => {
      const selection = part.checked ? matching : snapshot;
      // Do not export deleted material from a second tab or data added
      // between the preview and the user's confirmation.
      const current = await local.get(selection.map(row => row.key));
      if (selection.some(row => !current[row.key] || JSON.stringify(W.record(row.key,current[row.key])) !== JSON.stringify(row.saved))) fail(changed);
      if (selection.length > W.LIMITS.entries) fail('备份超过 16 MB，请减少条目。');
      const payload = W.backup(selection,{links:links.checked,excerpts:excerpts.checked});
      const blob = new Blob([JSON.stringify(payload)],{type:'application/json;charset=utf-8'});
      if (blob.size > W.LIMITS.file) fail('备份超过 16 MB，请减少条目。');
      const url = URL.createObjectURL(blob), a = node('a'); a.href = url;
      a.download = 'conversation-timeline-bookmarks-v2-'+new Date().toISOString().slice(0,10)+'.json';
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url),4000);
    });
    const summary = node('div','summary-box'); fields.append(summary);
    const part = check('backup-filter','只导出当前筛选结果');
    part.disabled = !matching.length || matching.length === snapshot.length;
    const links = check('backup-links','包含回跳地址');
    const excerpts = check('backup-excerpts','包含离线摘录');
    const detail = node('p','subtle'); fields.append(detail);
    function update() {
      const selection = part.checked ? matching : snapshot;
      const addresses = selection.filter(r => r.details.url).length, quotes = selection.filter(r => r.details.excerpt).length;
      links.disabled = !addresses; excerpts.disabled = !quotes;
      summary.textContent = 'v2 · '+t('{count} 条',{count:selection.length})+' · '+t('地址 {links} · 摘录 {texts}',{
        links:links.checked ? addresses : 0,texts:excerpts.checked ? quotes : 0});
      detail.textContent = t('文件含标题、标签和置顶状态。地址和摘录需单独勾选，文件未经加密。');
    }
    for (const control of [part,links,excerpts]) control.addEventListener('change',update);
    update();
  }
  async function importFile(file) {
    if (!file) return;
    if (file.size > W.LIMITS.file) fail('备份超过 16 MB，请减少条目。');
    let parsed,imported;
    try {
      parsed = JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      imported = W.readBackup(parsed);
    } catch { fail(invalid); }
    const result = W.merge(imported,await local.get(Object.keys(imported)));
    const candidates = Object.values(result.writes);
    show('导入备份','合并收藏',async () => {
      await lock(async () => {
        const last = W.merge(imported,await local.get(Object.keys(imported)));
        if (JSON.stringify(last.writes) !== JSON.stringify(result.writes)) fail(changed);
        if (candidates.length) await local.set(last.writes);
      });
      await reload(); notify(t('已导入 {count} 条收藏标记。',{count:candidates.length}));
    });
    $('submit').disabled = !candidates.length;
    fields.append(node('div','summary-box','v'+parsed.version+' · '+t('新增 {added} · 补充 {enriched} · 跳过 {skipped}',result)),
      node('p','',t('地址 {links} · 摘录 {texts}',{links:candidates.filter(x=>x.details?.url).length,
        texts:candidates.filter(x=>x.details?.excerpt).length})),
      node('p','subtle',t('保留本机已有的整理信息。导入后，文件中的地址和摘录将保存在本机。')));
  }
  $('form').addEventListener('submit',async event => {
    event.preventDefault();
    if (busy || $('submit').disabled || !submit) return;
    busy = true; $('submit').disabled = true; $('warning').hidden = true;
    try { await submit(); dialog.close(); }
    catch (error) { warn(errorText(error)); }
    finally { busy = false; $('submit').disabled = false; }
  });
  dialog.addEventListener('cancel',e => { if (busy) e.preventDefault(); });
  dialog.addEventListener('close',() => {
    if (dialog.open) return;
    fields.replaceChildren(); submit = null; $('warning').hidden = true;
    if (modalOrigin) {
      const {key,action,index} = modalOrigin;
      modalOrigin = null;
      const cards = [...$('cards').querySelectorAll('article')];
      const record = cards.find(card => card.dataset.id === key);
      const trigger = record && [...record.querySelectorAll('button')].find(b => b.dataset.action === action);
      // After deletion move to a safe action on the adjacent item.
      (trigger || cards[Math.min(index,cards.length-1)]?.querySelector('[data-action=edit]') || $('query')).focus({preventScroll:true});
    }
  });
  $('cancel').addEventListener('click',close); $('close').addEventListener('click',close);
  function search(value) {
    state.query = value; page = 1; render(true);
  }
  $('query').addEventListener('input',e => { if (!e.isComposing) search(e.target.value); });
  $('query').addEventListener('compositionend',e => search(e.target.value));
  document.addEventListener('keydown',e => {
    if (dialog.open || e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === '/' && !e.target.closest?.('input,textarea,select,[contenteditable]')) {
      e.preventDefault(); $('query').focus(); $('query').select();
    } else if (e.key === 'Escape' && e.target === $('query') && $('query').value) {
      e.preventDefault(); $('query').value = ''; search('');
    }
  });
  $('sort').addEventListener('change',e => setFilter({sort:e.target.value}));
  $('reset').addEventListener('click',() => {
    $('query').value = ''; setFilter({query:'',scope:'',category:'all',tag:''}); $('query').focus(); window.scrollTo(0,0);
  });
  for (const id of ['prev','next']) $(id).addEventListener('click',() => {
    page += id === 'next' ? 1 : -1; render(true); $('query').focus(); window.scrollTo(0,0);
  });
  $('export').addEventListener('click',exportFile);
  $('import').addEventListener('click',() => $('import-file').click());
  $('import-file').addEventListener('change',async event => {
    const file = event.target.files?.[0]; event.target.value = '';
    try { await importFile(file); }
    catch (error) { notify(errorText(error)); }
  });
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local' || !Object.keys(changes).some(k => C.isStarKey(k) || k.startsWith(C.SETTING_PREFIX))) return;
    void reload().catch(() => notify(t('无法读取扩展存储。')));
  });
  window.addEventListener('languagechange',() => { translate(); render(); });
  (async () => {
    await reload();
    if (from) {
      const source = {tab:Number(from[1]),key:from[2],stamp:from[3]};
      const info = await sourceInfo(source);
      source.address = W.address(source.key,info.address);
      const old = list.find(r => r.key === source.key);
      editor(old || {key:source.key,details:{}},source);
    }
  })().catch(error => notify(error.message === sourceLost ? t(sourceLost) : t('无法读取扩展存储。')));
})();
