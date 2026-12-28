/* Per-tab tools. A reference holds identities only. Nothing here writes
 * chat contents to storage or to a site's input, or opens a new chat. */
(function (root) {
  'use strict';
  const C = root.GTNextCore, R = root.GTNextReadingCore, W = root.GTNextWorkspaceCore;
  function mount(ctx) {
    const {el,t,get,panel,showSheet,closeSheet,cmd,findItem,describe,toast,copy,invalidate,assetAction} = ctx;
    let pinned = null, live = null, lastView = '';
    function token(item,asset) {
      return {key:item.key,stamp:R.stamp(item),code:asset?.kind === 'code' ? asset.index : null};
    }
    function resolve(ref) {
      const item = ref && findItem(ref.key);
      if (!item || R.stamp(item) !== ref.stamp || item.placeholder?.pending) return null;
      const code = ref.code !== null;
      const asset = code && R.resources(item.markdown || '').find(a => a.kind === 'code' && a.index === ref.code);
      if (code && !asset) return null;
      const label = describe(item)+(code ? ' · '+(asset.language || t('代码'))+' '+(asset.index+1) : '');
      const text = code ? asset.value : (item.markdown || item.text || '').replace(/\(<?data:image\/[^)\n]+>?\)/gi,'(…)');
      return {label,text,item,asset};
    }
    function clearPin() { pinned = null; closeSheet(); invalidate(); }
    function changed() { toast('内容已变化，请重新选择。'); }
    function openLibrary(event,item) {
      if (!event.isTrusted) return;
      const {scope,data} = get();
      const request = {type:'GTN_OPEN_LIBRARY'};
      if (item) {
        if (!scope.persistent) { toast('当前会话没有稳定编号，收藏仅在本页有效。'); return; }
        ctx.scanNow(true);
        const now = findItem(item.key);
        if (!now || R.stamp(now) !== R.stamp(item)) { changed(); return; }
        const keys = ctx.bookmarkKeys(now).map(k => C.starKey(scope,k));
        request.key = keys.find(k => data[k]) || keys[0];
        request.stamp = R.stamp(now);
      }
      void (async () => {
        try {
          const result = await chrome.runtime.sendMessage(request);
          if (!result?.ok) throw new Error();
          if (item && ctx.valid()) closeSheet();
        } catch { toast('无法打开收藏中心，请刷新页面。'); }
      })();
    }
    function menu(body,item,asset) {
      const ref = token(item,asset);
      if (!asset) {
        const save = cmd('organize-star','整理收藏',(_node,event) => openLibrary(event,item),'reading-menu-btn');
        if (!get().scope.persistent) {
          save.disabled = true; save.title = t(get().scope.private ? '此窗口的收藏仅在本页有效。' : '当前会话没有稳定编号，收藏仅在本页有效。');
          body.append(el('div','reading-hint',save.title));
        }
        body.append(save);
      }
      if (item.placeholder?.pending) return;
      const same = pinned && pinned.key === ref.key && pinned.code === ref.code && pinned.stamp === ref.stamp;
      if (same) { body.append(cmd('unpin-reference','取消固定',clearPin,'reading-menu-btn')); return; }
      if (pinned) body.append(cmd('compare-reference','与 A 对照',() => compare(pinned,ref),'reading-menu-btn compare-action'));
      body.append(cmd('pin-reference',pinned ? '替换参考 A' : '固定为参考 A',() => {
        ctx.scanNow(true);
        if (!resolve(ref)) { changed(); return; }
        pinned = ref; closeSheet(); invalidate(); toast('已固定 A，请选择另一条内容进行对照。');
      },'reading-menu-btn'));
    }
    function controls(target,library) {
      if (!pinned && !library) return;
      const line = el('div','reading-line workspace-tools');
      if (pinned) {
        const item = findItem(pinned.key);
        const label = item && R.stamp(item) === pinned.stamp ? describe(item)+(pinned.code === null ? '' : ' · '+t('代码')+' '+(pinned.code+1)) : t('原文已变化');
        line.append(el('span','reference-label','A · '+label),cmd('clear-reference','取消固定',clearPin,'reading-link'));
      }
      if (library) line.append(cmd('open-library','收藏中心',(_node,event) => openLibrary(event),'reading-link library-link'));
      target.append(line);
    }
    function compare(a,b) {
      ctx.scanNow(true);
      const left = resolve(a), right = resolve(b);
      if (!left || !right) { changed(); return; }
      const {body,actions,close} = showSheet(t('内容对照'));
      panel.classList.add('workspace-wide');
      const valid = () => [a,b].every(ref => {
        const m = findItem(ref.key); return m && R.stamp(m) === ref.stamp;
      });
      live = {valid,body};
      function check() { ctx.scanNow(true); if (valid()) return true; changed(); return false; }
      const options = el('div','reading-line compare-controls');
      const grid = el('div','compare-grid'), changes = el('div','compare-changes');
      const available = W.diff(left.text,right.text);
      panel.classList.toggle('compact-comparison',!!available && available.lines.length <= 9 &&
        left.text.length+right.text.length < 540);
      const tabs = [];
      const choose = how => {
        grid.hidden = how === 'diff'; changes.hidden = how !== 'diff'; grid.dataset.side = how;
        tabs.forEach(([key,button]) => button.setAttribute('aria-pressed',String(key === how)));
      };
      for (const [mode,name] of [['both','并排'],['a','A'],['b','B'],['diff','逐行差异']]) {
        const btn = cmd('compare-'+mode,name,() => choose(mode),'reading-btn compare-'+mode);
        if (mode === 'diff') btn.disabled = !available;
        tabs.push([mode,btn]); options.append(btn);
      }
      for (const [key,x] of [['a',left],['b',right]]) {
        const side = el('section','compare-side compare-'+key);
        const line = el('header','reading-line');
        line.append(el('strong','',key.toUpperCase()+' · '+x.label),
          cmd('original-'+key,'回到原文',() => {
            if (!check()) return;
            close(); const item = findItem(x.item.key);
            if (x.asset) assetAction({key:item.key,asset:x.asset,markdown:item.markdown},false);
            else void ctx.jump(item.key);
          },'reading-link'),
          cmd('copy-'+key,'复制',() => { if (check()) void copy(x.text); },'reading-link'));
        const pre = el('pre','',x.text); pre.tabIndex = 0;
        side.append(line,pre); grid.append(side);
      }
      body.append(options);
      if (available) {
        const {added,removed} = available;
        options.append(el('span','diff-count',added || removed ? '+ '+added+'  /  − '+removed : t('两段内容相同')));
        const lines = document.createDocumentFragment();
        for (const line of available.lines) {
          const row = el('div','diff-line '+line.op);
          row.append(el('span','',line.a || ''),el('span','',line.b || ''),
            el('span','',line.op === 'add' ? '+' : line.op === 'remove' ? '−' : ''),el('code','',line.text));
          lines.append(row);
        }
        changes.append(lines); changes.tabIndex = 0;
      } else body.append(el('p','reading-hint',t('内容较长，仅显示原文。')));
      body.append(grid,changes);
      actions.append(cmd('clear-reference','取消固定',clearPin),
        cmd('swap-reference','交换 A / B',() => { if (check()) compare(b,a); }),
        cmd('end-compare','返回目录',() => close(),'reading-btn primary'));
      const width = matchMedia('(max-width:760px)');
      const adapt = () => { if (!grid.hidden) choose(width.matches ? 'a' : 'both'); };
      width.addEventListener('change',adapt);
      live.release = () => width.removeEventListener('change',adapt);
      choose(width.matches ? 'a' : 'both');
    }
    function handoff(entries,verify) {
      const {body,actions,close} = showSheet(t('新对话上下文'));
      panel.classList.add('workspace-handoff');
      live = {valid:verify,body};
      const hint = el('p','reading-hint',t('只复制预览内容。请核对隐私信息，再自行粘贴。'));
      body.append(hint);
      const fields = [];
      for (const [id,label] of [['goal','目标'],['confirmed','已确认'],['todo','还没解决']]) {
        const field = el('label','context-field',t(label)), input = el('textarea','reading-note');
        input.dataset.field = id; input.maxLength = 4000; input.rows = 2; input.autocomplete = 'off';
        input.addEventListener('input',refresh);
        field.append(input); body.append(field); fields.push({label:t(label),input});
      }
      const preview = el('section','preview-entry context-preview'), title = el('strong'), text = el('pre');
      preview.append(title,text); body.append(preview);
      function refresh() {
        text.textContent = W.contextText(fields.map(f => ({label:f.label,value:f.input.value})),entries);
        title.textContent = t('预览')+' · '+t('{count} 条',{count:entries.length});
      }
      refresh();
      actions.append(cmd('cancel-context','取消',() => close()),
        cmd('copy-context','复制上下文',() => {
          ctx.scanNow(true);
          if (!verify()) { changed(); return; }
          refresh(); void copy(text.textContent);
        },'reading-btn primary'));
      fields[0].input.focus({preventScroll:true});
    }
    function sync(version) {
      if (lastView === version) return;
      lastView = version;
      if (live && !live.valid()) {
        const {body} = showSheet(t('原文已变化'));
        body.append(el('p','reading-warning',t('内容已变化，请重新选择。')));
      }
    }
    function closed() { live?.release?.(); live = null; panel.classList.remove('workspace-wide','workspace-handoff','compact-comparison'); }
    return {controls,menu,handoff,sync,closed,reset:() => { pinned = null; lastView = ''; closed(); }};
  }
  root.GTNextWorkspace = Object.freeze({mount});
})(globalThis);
