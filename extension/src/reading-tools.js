/* Directory tools. All search, selection and resource data is per conversation
 * and stays in this tab. The library editor runs on a separate extension page. */
(function (root) {
  'use strict';
  const C = root.GTNextCore, R = root.GTNextReadingCore, D = root.GTNextReadingDOM;
  function mount(ctx) {
    const {el,on,button,t,shadow,panel,search,searchWrap,filterRow,list,footer,readingActions,
      returnButton,exportActions,exportButton,footnote,get,describe,findItem,jump,toast} = ctx;
    const highlighter = D.highlighter(shadow,el);
    const tabs = el('nav','reading-tabs'), extra = el('div','reading-extra');
    const page = el('div','reading-page'), sheet = el('section','reading-sheet');
    sheet.hidden = page.hidden = true;
    sheet.setAttribute('role','dialog'); sheet.setAttribute('aria-modal','true');
    sheet.tabIndex = -1;
    const hitNav = el('div','hit-nav'); hitNav.hidden = true;
    search.after(hitNav);
    searchWrap.before(tabs); filterRow.after(extra); list.after(page); panel.append(sheet);
    const forward = button('forward-reading','','back','icon-button forward-reading');
    returnButton.after(forward); forward.hidden = true;
    function syncHistory(count, fromBack = false) {
      const lostForward = !count && shadow.activeElement === forward;
      forward.hidden = !count;
      if (lostForward) (returnButton.disabled ? search : returnButton).focus({preventScroll:true});
      else if (fromBack && count && document.activeElement === document.body && !shadow.activeElement) {
        forward.focus({preventScroll:true});
      }
    }
    const resume = button('resume-reading','',null,'text-button resume-reading');
    resume.hidden = true; readingActions.append(resume);
    const markHere = button('mark-reading','','bookmark','icon-button mark-reading');
    forward.after(markHere);
    const review = button('review-export','','list');
    exportButton.before(review);
    const picks = new Map(), assetCache = new Map();
    const kindNames = {code:'代码',table:'表格',link:'来源',math:'公式',image:'图片'};
    let view = 'messages', multi = false, repliesOnly = false, revision = 0, index = R.turns([]), selected;
    let kind = 'code', assetQuery = '', assetItems = [], assetView = '', notesView = '';
    let rangeValue = '', signature = '', cursor = -1, hits = R.searchIndex([],''), currentQuery = '';
    let restoreFocus = null, oldScroll = 0, currentReview = null, indexedItems = null, branchSignature = '';
    const previewLabel = el('span'), progressLabel = el('span');
    review.append(previewLabel); markHere.append(progressLabel);
    // A native checkbox dispatches change after click. Keep the modifier on the
    // specific control so keyboard activation and pointer input behave alike.
    const extended = new WeakSet();
    let anchorKey = '';
    on(list,'click',event => {
      if (!event.target.classList.contains('round-check')) return;
      if (event.shiftKey) extended.add(event.target);
      else extended.delete(event.target);
    });
    on(list,'change',event => {
      const field = event.target;
      if (!field.classList.contains('round-check') || !ctx.valid()) return;
      const key = field.dataset.key, group = index.byKey.get(key);
      if (!group) return;
      const anchor = anchorKey && extended.has(field) && index.byKey.get(anchorKey);
      extended.delete(field);
      if (anchor && anchor !== group) {
        const visible = [...new Set(get().filtered.map(item => index.byKey.get(item.key)))];
        const from = visible.indexOf(anchor), to = visible.indexOf(group);
        if (from >= 0 && to >= 0) {
          for (const turn of visible.slice(Math.min(from,to),Math.max(from,to)+1)) {
            // Do not refresh stale selections simply because a range crosses them.
            if (turn && selected.keys.has(turn) !== field.checked) choose(turn);
          }
        } else choose(group);
      } else choose(group);
      anchorKey = key; invalidate();
      ctx.row(key)?.row.querySelector('.round-check')?.focus({preventScroll:true});
    });
    function caption(node,key,values) {
      node.title = t(key,values); node.setAttribute('aria-label',node.title);
    }
    const menuIcons = {
      'copy-round':'copy','copy-reply':'reply','copy-message':'document','pick-this':'check',
      'organize-star':'star','pin-reference':'pin','unpin-reference':'pin',
      'compare-reference':'compare','show-question':'back'
    };
    function cmd(action,key,fn,cls = 'reading-btn',values = {}) {
      const node = button(action,t(key,values),null,cls);
      if (action === 'add-range' || action === 'clear-picks') {
        node.classList.add('range-action');
        node.append(ctx.icon(action === 'add-range' ? 'add' : 'close'), el('span','',node.title));
      } else node.textContent = node.title;
      if (node.classList.contains('reading-menu-btn') && menuIcons[action]) node.prepend(ctx.icon(menuIcons[action]));
      if (fn) node.addEventListener('click',event => {
        if (ctx.valid()) fn(node,event);
      });
      return node;
    }
    function invalidate() { revision++; assetView = ''; ctx.render(); }
    function closeSheet(focus = true) {
      if (sheet.hidden) return;
      workspace.closed(); sheet.hidden = true; sheet.replaceChildren(); currentReview = null;
      panel.classList.remove('has-reading-sheet'); panel.scrollTop = oldScroll;
      if (focus) (restoreFocus?.isConnected ? restoreFocus : tabs.querySelector('[aria-pressed=true]'))?.focus({preventScroll:true});
      restoreFocus = null;
    }
    function showSheet(label) {
      workspace.closed(); ctx.dismissToast();
      if (sheet.hidden) { restoreFocus = shadow.activeElement; oldScroll = panel.scrollTop; }
      const head = el('header','reading-head'), body = el('div','reading-sheet-body'), actions = el('div','reading-sheet-actions');
      const close = button('close-sheet',t('返回目录'),'chevron');
      close.addEventListener('click',() => closeSheet());
      head.append(close,el('strong','',label));
      currentReview = null;
      sheet.setAttribute('aria-label',label); sheet.replaceChildren(head,body,actions);
      sheet.hidden = false; panel.classList.add('has-reading-sheet'); panel.scrollTop = 0;
      close.focus({preventScroll:true});
      return {head,body,actions,close:closeSheet};
    }
    async function copy(text) {
      if (!text || !ctx.valid()) return;
      const route = get().route;
      try {
        await root.navigator.clipboard.writeText(text);
        if (route === get().route) toast('已复制');
      } catch {
        if (!ctx.valid() || route !== get().route || !get().panelOpen) return;
        const {body} = showSheet(t('手动复制'));
        const box = el('textarea','reading-copy');
        box.value = text; box.readOnly = true; box.setAttribute('aria-label',t('手动复制'));
        body.append(el('p','reading-hint',t('剪贴板不可用，请按 Ctrl/Cmd+C 复制。')),box);
        box.focus(); box.select();
      }
    }
    const workspace = root.GTNextWorkspace.mount({...ctx,cmd,showSheet,closeSheet,copy,invalidate,assetAction});
    const notes = root.GTNextAnnotations.mount({...ctx,showSheet,cmd,copy,invalidate,
      currentTurn:item => index.byKey.get(item.key), flash:highlighter.flash,
      onOpen:() => setView('notes')});
    function setView(next) {
      closeSheet(false);
      if (next !== view) discardPage();
      view = next; assetView = notesView = ''; page.scrollTop = 0;
      invalidate();
    }
    function updateTabs() {
      const focused = tabs.contains(shadow.activeElement) && shadow.activeElement.dataset.action;
      const names = [['messages','消息'],['assets','内容'],['notes','标注']];
      const nodes = names.map(([key,label]) => {
        const node = cmd('view-'+key,label,() => {
          setView(key); tabs.querySelector('[data-action="view-'+key+'"]')?.focus({preventScroll:true});
        },'reading-tab');
        node.setAttribute('aria-pressed',String(key === view)); return node;
      });
      const choose = cmd('pick-mode',multi ? '完成' : '多选',() => {
        multi = !multi; anchorKey = ''; setView('messages');
        tabs.querySelector('[data-action="pick-mode"]')?.focus({preventScroll:true});
      },'reading-tab pick-mode');
      choose.replaceChildren(ctx.icon('check'),el('span','pick-label',choose.title));
      if (picks.size) {
        choose.append(el('span','pick-count',String(picks.size)));
        choose.setAttribute('aria-description',t('预览 {count} 轮',{count:picks.size}));
      }
      choose.setAttribute('aria-pressed',String(multi));
      const modes = el('div','reading-modes');
      modes.append(...nodes);
      tabs.setAttribute('aria-label',t('对话导航')); tabs.replaceChildren(modes,choose);
      if (focused) tabs.querySelector('[data-action="'+focused+'"]')?.focus({preventScroll:true});
      panel.dataset.readingView = view;
      page.hidden = view === 'messages';
    }
    function goOccurrence(direction = 1,key = '') {
      if (!hits.count) return false;
      const messages = get().filtered;
      if (key) cursor = hits.rows.get(key)?.start ?? 0;
      else cursor = cursor < 0 ? (direction < 0 ? hits.count-1 : 0) : (cursor+direction+hits.count)%hits.count;
      const item = messages.findLast(m => (hits.rows.get(m.key)?.start ?? Infinity) <= cursor);
      const row = hits.rows.get(item?.key);
      if (!row) return false;
      const n = cursor-row.start, regex = hits.regex, position = cursor+1, total = hits.count;
      showCounter();
      ctx.reveal(item.key);
      if (!row.hits) { void jump(item.key); return true; }
      const expected = item.text, q = currentQuery;
      void jump(item.key,null,{
        resolve:current => q === currentQuery && (item.truncated || expected === current.text) ?
          D.searchAnchor(current,regex,n,row.hits) : null,
        after:node => {
          if (q !== currentQuery || position-1 !== cursor) return;
          if (!node) return toast('原文位置已变化，已定位到消息。');
          highlighter.flash(node);
          const counter = t('第 {current} / {total} 处',{current:position,total});
          if (key && ctx.onRail(key)) toast('已定位到{name}',{name:describe(item)+' · '+counter});
          else if (!get().panelOpen) toast('第 {current} / {total} 处',{current:position,total});
        }
      });
      return true;
    }
    function showCounter() {
      const count = hitNav.querySelector('.hit-count');
      if (count) count.textContent = (cursor < 0 ? '–' : cursor+1) + ' / ' + hits.count;
      for (const row of list.querySelectorAll('.is-hit')) row.classList.remove('is-hit');
      if (cursor >= 0) {
        const message = get().filtered.findLast(m => (hits.rows.get(m.key)?.start ?? Infinity) <= cursor);
        if (message) ctx.row(message.key)?.row.classList.add('is-hit');
      }
    }
    function clearSelection() {
      picks.clear(); rangeValue = anchorKey = ''; repliesOnly = false;
      invalidate();
      const next = multi ? extra.querySelector('.range-field') : tabs.querySelector('[data-action="pick-mode"]');
      next?.focus({preventScroll:true});
    }
    function updateExtra(hidden) {
      const focused = (extra.contains(shadow.activeElement) || hitNav.contains(shadow.activeElement)) && shadow.activeElement.dataset.action;
      const editing = shadow.activeElement?.classList.contains('range-field');
      const caret = editing && shadow.activeElement.selectionStart;
      extra.replaceChildren();
      if (view === 'messages') workspace.controls(extra,get().starredOnly);
      if (hidden) extra.append(cmd('show-hidden','另有 {count} 条',ctx.allRoles,'reading-link',{count:hidden}));
      hitNav.hidden = !hits.count;
      if (hits.count) {
        const count = el('span','hit-count'); count.setAttribute('aria-live','polite');
        const prior = button('prev-hit',t('上一处'),'up'), next = button('next-hit',t('下一处'),'down');
        prior.title += ' · Shift+Enter'; next.title += ' · Enter';
        prior.setAttribute('aria-keyshortcuts','Shift+Enter'); next.setAttribute('aria-keyshortcuts','Enter');
        prior.addEventListener('click',() => goOccurrence(-1)); next.addEventListener('click',() => goOccurrence());
        hitNav.replaceChildren(count,prior,next); showCounter();
      } else hitNav.replaceChildren();
      if (multi) {
        const range = el('input','range-field'); range.maxLength = 1000;
        range.placeholder = t('轮次，如 2,7-9'); range.setAttribute('aria-label',range.placeholder);
        range.value = rangeValue; range.autocomplete = 'off';
        range.addEventListener('input',() => { rangeValue = range.value; });
        const add = () => {
          const numbers = R.parseRanges(range.value,index.numbered.length);
          if (!numbers) { toast('请输入 1 至 {max} 之间的有效轮次。',{max:index.numbered.length}); range.focus(); return; }
          for (const n of numbers) choose(index.numbered[n-1],true);
          rangeValue = ''; invalidate();
        };
        range.addEventListener('keydown',e => { if (!e.isComposing && e.keyCode !== 229 && e.key === 'Enter') { e.preventDefault(); add(); } });
        const line = el('div','reading-line');
        line.append(range,cmd('add-range','添加',add),cmd('pick-visible','选中列表',() => {
          for (const group of new Set(get().filtered.map(m => index.byKey.get(m.key)))) choose(group,true);
          invalidate();
        }),cmd('clear-picks','清空',clearSelection));
        extra.append(line);
        if (editing) { range.focus({preventScroll:true}); range.setSelectionRange(caret,caret); }
      }
      if (picks.size) {
        const summary = el('div','reading-line selection-summary');
        const preview = cmd('preview-picked','预览 {count} 轮',() => previewExport('picked'),'reading-btn primary',{count:picks.size});
        preview.disabled = !selected.messages.length || !!selected.changedKeys.size;
        const label = el('label','reading-check'), only = el('input');
        only.type = 'checkbox'; only.checked = repliesOnly; only.dataset.action = 'replies-only';
        only.addEventListener('change',() => { repliesOnly = only.checked; invalidate(); });
        label.append(only,t('仅回复'));
        summary.append(label,el('span','reading-hint',t('{count} 条',{count:selected.messages.length})),preview);
        if (!multi) {
          const clear = button('clear-picks',t('清空选择'),'close');
          clear.addEventListener('click',clearSelection); summary.append(clear);
        }
        extra.append(summary);
        const visible = new Set(get().filtered.map(m => index.byKey.get(m.key)));
        const outside = selected.groups.filter(group => !visible.has(group)).length;
        if (outside) extra.append(el('div','reading-hint outside-picks',t('其中 {count} 轮在当前筛选外',{count:outside})));
        if (selected.changedKeys.size) extra.append(cmd('remove-changed','{count} 轮已变化，移除后重选',() => {
          selected.changedKeys.forEach(id => picks.delete(id)); invalidate();
        },'reading-warning reading-link',{count:selected.changedKeys.size}));
      }
      extra.hidden = !extra.childElementCount;
      if (focused && !editing) {
        const replacement = [...extra.querySelectorAll('[data-action]'),...hitNav.querySelectorAll('[data-action]')].find(node => node.dataset.action === focused);
        if (replacement && !replacement.disabled) replacement.focus({preventScroll:true});
        else search.focus({preventScroll:true});
      }
    }
    function choose(group,add = false) {
      if (!group) return;
      const id = selected.keys.get(group) || group.items[0].key;
      if (!add && picks.has(id)) picks.delete(id);
      else picks.set(id,R.pick(group));
    }
    function decorate(row,item,meta,body,star) {
      const group = index.byKey.get(item.key), hit = hits.rows.get(item.key);
      if (hit?.hits > 1) meta.append(el('span','row-count',t('{count} 处',{count:hit.hits})));
      if (item.role === 'assistant' && group?.prompt && (hit || get().starredOnly)) {
        const label = describe(group.prompt)+' · '+C.excerpt(ctx.itemText(group.prompt,true),54);
        const context = button('go-question',label,null,'row-question');
        context.textContent = label; context.dataset.key = group.prompt.key;
        body.append(context);
      }
      const controls = el('div','row-tools');
      const more = button('row-more',t('更多操作'),'more');
      more.dataset.key = item.key;
      controls.append(star,more); row.append(controls);
      if (multi && group) {
        const checkbox = el('input','round-check'); checkbox.type = 'checkbox';
        checkbox.checked = selected.keys.has(group);
        const label = group.number ? t('选择第 {number} 轮',{number:group.number}) : t('选择这条消息');
        checkbox.dataset.key = item.key; checkbox.dataset.action = 'pick-round';
        checkbox.setAttribute('aria-label',label); checkbox.title = label;
        row.prepend(checkbox);
        if (checkbox.checked) row.classList.add('is-picked');
      }
    }
    function rowMenu(key) {
      if (!ctx.valid()) return;
      ctx.scanNow(true);
      const item = findItem(key), group = index.byKey.get(item?.key);
      if (!group) return;
      const {body,close} = showSheet(group.number ? t('第 {number} 轮',{number:group.number}) : describe(item));
      const summary = el('div','reading-context');
      for (const entry of group.items) {
        summary.append(el('strong','',describe(entry)),el('p','',C.excerpt(ctx.itemText(entry),132)));
      }
      body.append(summary);
      if (!group.prompt || !group.replies.length) body.append(el('div','reading-warning',t('这轮问答不完整，仅包含已读取的消息。')));
      const snapshot = R.pick(group);
      function recheck() {
        ctx.scanNow(true);
        const now = index.byKey.get(findItem(key)?.key);
        if (!now || JSON.stringify(R.pick(now)) !== JSON.stringify(snapshot)) {
          close(); toast('内容已变化，请重新选择。'); return null;
        }
        return now;
      }
      const copyTurn = cmd('copy-round','复制本轮问答',() => {
        const now = recheck(); if (now) void copy(ctx.entriesFor(now.items).map(e => '## '+e.heading+'\n\n'+e.body).join('\n\n'));
      },'reading-menu-btn');
      copyTurn.disabled = !group.prompt || !group.replies.length;
      const copyReply = cmd('copy-reply','仅复制回复',() => {
        const now = recheck(); if (now) void copy(ctx.entriesFor(now.replies).map(e => e.body).join('\n\n'));
      },'reading-menu-btn');
      copyReply.disabled = !group.replies.length;
      body.append(copyTurn,copyReply,cmd('copy-message','复制这条消息',() => {
        if (recheck()) void copy(ctx.entriesFor([findItem(key)])[0].body);
      },'reading-menu-btn'),cmd('pick-this',selected.keys.has(group) ? '取消选择本轮' : '选择本轮',() => {
        const now = recheck(); if (!now) return;
        choose(now); multi = true; close(); invalidate();
      },'reading-menu-btn'));
      workspace.menu(body,item);
      if (group.prompt && item !== group.prompt) body.append(cmd('show-question','回到提问',() => {
        close(); void jump(group.prompt.key);
      },'reading-menu-btn'));
    }
    function coverage(messages, warningsOnly = false) {
      const state = get();
      const incomplete = messages.some(m => m.placeholder?.pending || m.truncated && !m.markdown);
      const streaming = !!document.querySelector('[data-is-streaming="true"],[data-testid="stop-button"],.result-streaming,model-response .loading');
      if (warningsOnly) return streaming || incomplete ? t('有消息可能尚未完成。') : '';
      return [t(state.historyStage === 'loading' ? '历史加载中，早期消息可能缺失。' :
        state.historyStage === 'partial' ? '部分历史尚未读取。' : state.complete ? '仅当前分支' : '仅含已加载内容'),
        streaming || incomplete ? t('有消息可能尚未完成。') : ''].filter(Boolean).join(' · ');
    }
    function reviewMessages(mode) {
      if (mode === 'picked') return selected.messages;
      return mode === 'filtered' ? get().filtered : get().items;
    }
    function reviewLabel(mode) {
      return t(mode === 'picked' ? (repliesOnly ? '已选回复' : '已选问答') : mode === 'filtered' ? '当前显示列表' : '提问与回复');
    }
    function reviewId(mode) {
      return JSON.stringify([mode,reviewLabel(mode),get().lang,reviewMessages(mode).map(m => [m.key,m.roleOrdinal,R.stamp(m)])]);
    }
    async function previewExport(mode) {
      const route = get().route;
      if (!await ctx.prepare() || route !== get().route || !get().panelOpen) return;
      const {body,actions} = showSheet(t('导出预览'));
      const messages = reviewMessages(mode);
      if (mode !== 'picked') {
        const scopes = el('div','reading-line');
        for (const option of ['all','filtered']) {
          const btn = cmd('preview-'+option,option === 'all' ? '全部 {count} 条' : '列表 {count} 条',() => previewExport(option),
            'reading-btn',{count:reviewMessages(option).length});
          btn.setAttribute('aria-pressed',String(mode === option)); scopes.append(btn);
        }
        body.append(scopes);
      }
      if (mode === 'picked') {
        const label = el('label','reading-check preview-toggle'), only = el('input');
        only.type = 'checkbox'; only.checked = repliesOnly; only.dataset.action = 'preview-replies';
        only.addEventListener('change',() => {
          repliesOnly = only.checked; currentReview = null; invalidate(); void previewExport('picked');
        });
        label.append(only,t('仅回复')); body.append(label);
      }
      const info = el('div','reading-context review-context');
      info.append(el('strong','',reviewLabel(mode)+' · '+t('{count} 条',{count:messages.length})));
      const scope = coverage(messages);
      info.title = scope;
      if (get().historyStage === 'loading' || get().historyStage === 'partial' || coverage(messages,true)) {
        info.append(el('div','reading-warning',scope));
      }
      if (get().historyStage === 'partial') info.append(cmd('retry-history','重新识别',() => { ctx.retry(); closeSheet(); },'reading-link'));
      if (mode === 'picked' && selected.incomplete) info.append(el('div','reading-warning',t('部分问答不完整，请核对预览。')));
      body.append(info);
      if (mode === 'picked' && selected.changedKeys.size) {
        body.append(el('p','reading-warning',t('内容已变化，请重新选择。'))); return;
      }
      if (!messages.length) { body.append(el('div','empty',t('没有符合条件的消息'))); return; }
      const token = reviewId(mode);
      currentReview = {mode,token};
      const entries = ctx.entriesFor(messages);
      if (mode === 'picked') {
        const verify = () => token === reviewId(mode) && !selected.changedKeys.size;
        info.append(cmd('handoff','新对话上下文',() => {
          if (verified()) workspace.handoff(entries,verify);
        },'reading-btn handoff-action'));
      }
      for (const entry of entries) {
        const section = el('section','preview-entry');
        // Keep the readable alt text in the preview without printing megabytes
        // of image payload. The saved Markdown and PDF still use the full body.
        const preview = entry.body.replace(/\(<?data:image\/[^)\n]+>?\)/gi,'(…)');
        section.append(el('strong','',entry.heading),el('pre','',preview)); body.append(section);
      }
      function verified() {
        ctx.scanNow(true);
        if (!currentReview || token !== reviewId(mode) || (mode === 'picked' && selected.changedKeys.size)) {
          toast('内容已变化，请重新选择。'); return false;
        }
        return true;
      }
      actions.append(cmd('copy-selection','复制 Markdown',() => {
        if (verified()) void copy(ctx.asMarkdown(entries,reviewLabel(mode)));
      }));
      for (const format of root.GTNextPDF ? ['Markdown','PDF'] : ['Markdown']) {
        const download = button('save-'+format.toLowerCase(),t('导出')+' '+format,'download','reading-btn primary');
        download.append(format === 'Markdown' ? 'MD' : 'PDF');
        download.addEventListener('click',async () => {
          if (!ctx.valid() || !verified()) return;
          download.disabled = true;
          try {
            if (await ctx.prepare() && download.isConnected && verified()) await ctx.deliver(entries,reviewLabel(mode),format);
          } catch { toast('导出失败，请稍后重试。'); }
          finally { download.disabled = false; }
        });
        actions.append(download);
      }
    }
    function assetHeader(item,asset) {
      const spec = asset.kind === 'table' ? asset.rows+' × '+asset.cols :
        asset.language || asset.domain || '';
      const group = index.byKey.get(item.key);
      const owner = group?.number ? t('第 {number} 轮',{number:group.number}) : describe(item);
      return [owner,t(kindNames[asset.kind])+' '+(asset.index+1),spec].filter(Boolean).join(' · ');
    }
    function assetPreview(entry) {
      const item = findItem(entry.key);
      if (!item || item.markdown !== entry.markdown) { toast('内容已变化，请重新选择。'); return; }
      const {body,actions,close} = showSheet(assetHeader(item,entry.asset));
      const preview = el('div','preview-entry');
      preview.append(el('strong','',describe(item)), el('pre','',entry.asset.value)); body.append(preview);
      if (entry.asset.kind === 'code') workspace.menu(body,item,entry.asset);
      actions.append(cmd('preview-asset-go','回到原文',() => { close(); assetAction(entry,false); }),
        cmd('preview-asset-copy',entry.asset.kind === 'table' ? '复制 TSV' : '复制',() => assetAction(entry,true),'reading-btn primary'));
    }
    function assetAction(entry,doCopy) {
      if (!ctx.valid()) return;
      ctx.scanNow(true);
      const item = findItem(entry.key);
      if (!item || (item.markdown || '') !== entry.markdown) {
        toast('内容已变化，请重新选择。'); return;
      }
      if (doCopy) { void copy(entry.asset.value); return; }
      void jump(item.key,null,{
        resolve:current => current.markdown === entry.markdown ? D.resourceAnchor(current,entry.asset) : null,
        after:node => {
          if (!node) toast('原文位置已变化，已定位到消息。');
          else { highlighter.flash(node); toast('已定位到{name}',{name:assetHeader(item,entry.asset)}); }
        }
      });
    }
    function renderAssets() {
      const {items,lang} = get();
      const next = lang+'|'+kind+'|'+items.map(m => m.signature || m.key).join('|');
      if (assetView === next && assetCache.size === items.length &&
          items.every(m => assetCache.get(m.key)?.markdown === (m.markdown || ''))) return;
      assetView = next; assetItems = [];
      const live = new Set();
      for (const item of items) {
        const key = item.key, markdown = item.markdown || '';
        live.add(key);
        if (assetCache.get(key)?.markdown !== markdown) {
          const rows = R.resources(markdown).map(asset => ({key,markdown,asset}));
          assetCache.set(key,{markdown,rows});
        }
        assetItems.push(...assetCache.get(key).rows);
      }
      for (const key of assetCache.keys()) if (!live.has(key)) assetCache.delete(key);
      const nav = el('div','asset-tabs'), input = el('input','asset-search'), results = el('div','asset-results');
      const available = new Map(Object.keys(kindNames).map(type => [type,0]));
      for (const {asset} of assetItems) available.set(asset.kind,available.get(asset.kind)+1);
      const first = [...available].find(([,count]) => count > 0);
      if (!available.get(kind)) { if (first) kind = first[0]; assetQuery = ''; }
      for (const [type,label] of Object.entries(kindNames)) {
        const count = available.get(type);
        if (!count) continue;
        const btn = cmd('assets-'+type,label,() => {
          kind = type; assetQuery = ''; page.scrollTop = 0; renderAssets();
          page.querySelector('[data-action="assets-'+type+'"]')?.focus({preventScroll:true});
        },'reading-btn');
        btn.append(el('span','asset-count',String(count))); btn.setAttribute('aria-pressed',String(kind === type));
        nav.append(btn);
      }
      input.type = 'search'; input.autocomplete = 'off'; input.maxLength = 200;
      input.placeholder = t('搜索内容或语言…'); input.setAttribute('aria-label',input.placeholder);
      input.value = assetQuery;
      function filter() {
        results.replaceChildren();
        const q = assetQuery.toLocaleLowerCase().trim();
        for (const entry of assetItems) {
          const {asset,key} = entry;
          if (asset.kind !== kind || q && !(asset.label+' '+asset.value+' '+(asset.language || '')).toLocaleLowerCase().includes(q)) continue;
          const item = findItem(key); if (!item) continue;
          const row = el('div','reading-card');
          const go = button('asset-go',assetHeader(item,asset),null,'reading-card-link');
          go.append(el('span','reading-kicker',go.title),el('span','asset-label',asset.label));
          go.addEventListener('click',() => assetAction(entry,false));
          if (kind === 'table' && item.tableSpans?.[asset.index]) {
            go.append(el('span','reading-warning',t('含合并单元格，请核对粘贴结果。')));
          }
          row.append(go);
          if (!(kind === 'image' && asset.local && asset.value === '🖼')) {
            const label = kind === 'table' ? '复制 TSV' : kind === 'link' || kind === 'image' && !asset.local ? '复制链接' : '复制';
            const actions = el('div','asset-actions');
            actions.append(cmd('asset-copy',label,() => assetAction(entry,true),'reading-link'));
            if (kind === 'code' || kind === 'table' || kind === 'link') {
              actions.append(cmd('asset-preview','预览',() => assetPreview(entry),'reading-link'));
            }
            row.append(actions);
          }
          results.append(row);
        }
        if (!results.childElementCount) {
          const empty = el('div','empty');
          empty.append(el('strong','',t(q ? '没有匹配的内容' : '当前范围没有这类内容。')));
          if (q) empty.append(cmd('clear-asset-search','清空搜索',() => {
            input.value = assetQuery = ''; filter(); input.focus({preventScroll:true});
          }));
          results.append(empty);
        }
      }
      input.addEventListener('input',event => {
        if (!event.isComposing) { assetQuery = input.value; page.scrollTop = 0; filter(); }
      });
      input.addEventListener('compositionend',() => { assetQuery = input.value; page.scrollTop = 0; filter(); });
      input.addEventListener('keydown',event => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape' && input.value) {
          event.preventDefault(); event.stopPropagation(); input.value = assetQuery = ''; page.scrollTop = 0; filter();
        } else if (event.key === 'Enter' && !event.repeat) {
          event.preventDefault(); results.querySelector('[data-action=asset-go]')?.click();
        } else if (event.key === 'ArrowDown') {
          const first = results.querySelector('[data-action=asset-go]');
          if (first) { event.preventDefault(); first.focus(); }
        }
      });
      const focused = shadow.activeElement?.classList.contains('asset-search');
      const caret = focused && shadow.activeElement.selectionStart;
      const controls = el('div','asset-controls');
      if (assetItems.length) controls.append(nav,input);
      workspace.controls(controls,false);
      if (kind === 'link' && available.get('link')) controls.append(el('div','reading-hint',t('来自已加载消息的链接，内容未经核实。')));
      controls.hidden = !controls.childElementCount;
      page.replaceChildren(controls,results); filter();
      if (focused) { input.focus({preventScroll:true}); input.setSelectionRange(caret,caret); }
    }
    function update(hiddenCount) {
      const state = get();
      const {items,filtered,query,lang,starredOnly,panelOpen} = state;
      if (indexedItems !== items) {
        indexedItems = items;
        branchSignature = C.hash(items.map(m => m.key+':'+m.signature).join('|'));
        index = R.turns(items);
      }
      const filterSignature = filtered.map(m => m.key).join('|');
      const next = [revision,lang,branchSignature,filterSignature,query,starredOnly,hiddenCount,panelOpen,state.role,state.nearby].join('\n');
      if (!picks.size) repliesOnly = false;
      selected = R.resolvePicks(picks,index,findItem,repliesOnly);
      workspace.sync(next);
      syncHistory(state.forward);
      caption(forward,'前进到下一处'); caption(markHere,'读到这里');
      caption(review,'导出预览'); caption(resume,'继续阅读');
      previewLabel.textContent = t('预览'); progressLabel.textContent = t('读到这里');
      resume.textContent = t('继续阅读'); review.disabled = !items.length;
      markHere.disabled = !items.length;
      notes.sync(branchSignature);
      markHere.hidden = !notes.progressEnabled(); resume.hidden = !notes.progressEnabled() || !notes.progress();
      const warning = coverage(items,true);
      footnote.textContent = warning; footnote.hidden = !warning;
      footnote.title = ctx.historySummary();
      exportButton.querySelector('span').textContent = t('导出对话')+' · '+items.length;
      if (currentReview && (currentReview.token !== reviewId(currentReview.mode) ||
          currentReview.mode === 'picked' && selected.changedKeys.size)) {
        const {body} = showSheet(t('导出预览'));
        body.append(el('div','reading-warning',t('内容已变化，请重新选择。')));
      }
      if (signature !== next) {
        signature = next;
        const key = [query,starredOnly,state.role,filterSignature].join('\n');
        if (key !== currentQuery) { currentQuery = key; cursor = -1; anchorKey = ''; highlighter.clear(); }
        hits = R.searchIndex(filtered,query);
        if (cursor >= hits.count) cursor = -1;
        if (panelOpen) { updateTabs(); updateExtra(hiddenCount); }
      }
      if (panelOpen && view === 'assets') renderAssets();
      if (panelOpen && view === 'notes') {
        const version = next+'|'+notes.version();
        if (notesView !== version) { notesView = version; notes.render(page); }
      }
      return revision+'|'+state.role+'|'+branchSignature;
    }
    function onAction(action,node) {
      if (action === 'row-more') { rowMenu(node.dataset.key); return true; }
      if (action === 'go-question') { void jump(node.dataset.key); return true; }
      if (action === 'forward-reading') { ctx.advance(); return true; }
      if (action === 'mark-reading') { void notes.saveProgress(); return true; }
      if (action === 'resume-reading') { notes.resume(); return true; }
      if (action === 'review-export') { void previewExport(get().query || get().starredOnly || get().nearby ? 'filtered' : 'all'); return true; }
      if (action === 'goto' && hits.count) return goOccurrence(1,node.dataset.key);
      return false;
    }
    // Do not leave a hidden copy of note text or resource previews in the
    // site's DOM. Reconstruct the view only when the user opens it again.
    function discardPage() {
      page.replaceChildren();
      assetView = notesView = '';
      assetCache.clear(); assetItems = [];
    }
    function suspend() {
      highlighter.clear(); notes.suspend();
    }
    function reset() {
      closeSheet(false); suspend(); notes.reset(); workspace.reset();
      assetCache.clear(); assetItems = []; assetQuery = rangeValue = currentQuery = signature = assetView = notesView = '';
      cursor = -1; kind = 'code'; anchorKey = ''; picks.clear(); multi = repliesOnly = false;
      indexedItems = null; branchSignature = ''; index = R.turns([]); hits = R.searchIndex([],''); selected = null; view = 'messages';
      panel.dataset.readingView = view; page.hidden = true; page.replaceChildren(); extra.replaceChildren();
      hitNav.replaceChildren(); hitNav.hidden = true;
      revision++;
    }
    function keyboard(event) {
      if (sheet.hidden || event.key !== 'Tab') return false;
      const nodes = [...sheet.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')].filter(n => n.getClientRects().length);
      if (!nodes.length) return false;
      const current = shadow.activeElement;
      if (event.shiftKey && current === nodes[0]) { event.preventDefault(); nodes.at(-1).focus(); }
      else if (!event.shiftKey && current === nodes.at(-1)) { event.preventDefault(); nodes[0].focus(); }
      return true;
    }
    return {
      update,decorate,showCounter,onAction,reset,suspend,keyboard,goOccurrence,coverage,
      history:fromBack => syncHistory(get().forward,fromBack),
      close:() => { closeSheet(false); discardPage(); highlighter.clear(); },
      escape:() => { if (!sheet.hidden) { closeSheet(); return true; } return false; },
      messages:() => { closeSheet(false); if (view !== 'messages') setView('messages'); },
      changed:changes => notes.changed(changes),
      invalidateDOM:() => notes.invalidateDOM(),
      cleanup:() => notes.cleanup(),
      clearFlash:highlighter.clear
    };
  }
  root.GTNextReadingTools = Object.freeze({mount});
})(globalThis);
