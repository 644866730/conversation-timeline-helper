(function () {
  'use strict';
  const C = globalThis.GTNextCore, I = globalThis.GTNextI18n, $ = id => document.getElementById(id);
  let data = {}, settings = {...C.DEFAULTS}, lastStatus = null, noticeTimer = 0, savingTimer = 0, statusBusy = false;
  let connected = null, saveState = '', currentNotice = null;
  const dirtySelectors = new Set();
  const backupErrors = ['不是有效的 对话时间轴助手 收藏备份。', '备份条目超过 20,000 条限制。', '备份中存在无效的收藏记录，未导入。'];
  const t = (key, values = {}) => I.t(key, values, settings.language || 'auto');
  const updateNotice = globalThis.GTNextUpdateNotice?.mount({
    before:$('general'), t, focusAfter:()=>document.querySelector('.tabs [aria-selected="true"]')
  });
  function renderNotice() {
    if (!currentNotice) return;
    const values = {...currentNotice.values};
    if (currentNotice.key === '导入失败：{error}') values.error = t(values.error);
    $('notice').textContent = t(currentNotice.key, values);
  }
  const noticeBox = $('notice').parentElement;
  let previousFocus;
  function dismissNotice() {
    clearTimeout(noticeTimer);
    const restore = document.activeElement === $('dismiss-notice');
    noticeBox.hidden = true; currentNotice = null;
    if (restore) (previousFocus?.getClientRects().length ? previousFocus : document.querySelector('.tabs [aria-selected=true]')).focus();
  }
  $('dismiss-notice').addEventListener('click', dismissNotice);
  function notify(key, sticky = false, values = {}) {
    if (!noticeBox.contains(document.activeElement)) previousFocus = document.activeElement;
    currentNotice = {key, values}; renderNotice(); noticeBox.hidden = false;
    clearTimeout(noticeTimer);
    if (!sticky) noticeTimer = setTimeout(dismissNotice, 3500);
  }
  function showSaveState(key = '') {
    clearTimeout(savingTimer); saveState = key;
    $('saved-state').textContent = key ? t(key) : '';
    if (key === '已保存') savingTimer = setTimeout(() => showSaveState(), 1500);
  }
  function translate() {
    document.documentElement.lang = I.resolve(settings.language || 'auto');
    updateNotice?.sync(data,true);
    for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
    for (const [dataName, attribute] of [['i18nTitle','title'],['i18nAria','aria-label'],['i18nPlaceholder','placeholder']]) {
      for (const node of document.querySelectorAll('[data-' + dataName.replace(/[A-Z]/g, char => '-' + char.toLowerCase()) + ']')) node.setAttribute(attribute, t(node.dataset[dataName]));
    }
    $('language').options[0].textContent = t('跟随浏览器');
    $('saved-state').textContent = saveState ? t(saveState) : '';
    for (const key of ['toggle','search']) {
      const field = $('key-'+key);
      field.options[0].textContent = t('已关闭'); field.value = settings.hotkeys[key]; field.disabled = !settings.keyboard;
    }
    $('bookmark-count').textContent = t('{count} 条', {count:Object.keys(data).filter(C.isStarKey).length});
    const count = prefix => Object.keys(data).filter(key => key.startsWith(prefix)).length;
    const marks = count('gtn:mark:'), progress = count('gtn:progress:');
    $('reading-count').textContent = t('{count} 条',{count:marks+progress});
    $('clear-notes').disabled = !marks; $('clear-progress').disabled = !progress;
    renderStatus(); renderNotice();
  }
  for (const language of I.LANGUAGES) {
    const option = document.createElement('option'); option.value = language.value; option.textContent = language.label; $('language').append(option);
  }
  for (const key of ['toggle','search']) {
    const field = $('key-'+key);
    field.append(new Option('', ''));
    for (const prefix of ['Alt+Shift','Ctrl+Alt','Ctrl+Shift']) {
      const group = document.createElement('optgroup'); group.label = prefix;
      for (const char of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
        const combo = prefix+'+'+char; group.append(new Option(combo,combo));
      }
      field.append(group);
    }
    field.addEventListener('change',() => {
      const hotkeys = {...settings.hotkeys,[key]:field.value};
      if (!C.validHotkeys(hotkeys)) { field.value = settings.hotkeys[key]; notify('两个快捷键不能相同。'); return; }
      void save('hotkeys',hotkeys);
    });
  }
  for (const id of ['open-library','library-backup']) $(id).addEventListener('click',async () => {
    try { await chrome.tabs.create({url:chrome.runtime.getURL('popup/library.html')}); }
    catch { notify('无法打开收藏中心，请刷新页面。'); }
  });
  function populate() {
    settings = C.settingsFromStorage(data);
    for (const key of Object.keys(C.DEFAULTS)) {
      const field = $(key); if (!field) continue;
      if (key.startsWith('custom') && (document.activeElement === field || dirtySelectors.has(key))) continue;
      if (field.type === 'checkbox') field.checked = settings[key]; else field.value = String(settings[key]);
    }
    for (const key of ['selection','progress']) $(key).checked = data['gtn:reader:'+key] !== false;
    applyTheme(); translate();
  }
  function applyTheme() {
    const theme = settings.theme === 'auto' ? lastStatus?.theme : settings.theme;
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  }
  // A stable poll must not replace the live region's text nodes.
  function statusText(id, value) {
    const node = $(id);
    if (node.textContent !== value) node.textContent = value;
  }
  function renderStatus() {
    const card = document.querySelector('.status-card');
    const status = connected && lastStatus, active = !!status?.enabled, history = status?.history || {};
    const state = connected == null ? 'waiting' : connected ? 'connected' : 'offline';
    if (card.dataset.connection !== state) card.dataset.connection = state;
    card.querySelector('.metrics').hidden = !active;
    card.querySelector('.status-actions').hidden = !active;
    for (const id of ['open-directory', 'rescan', 'rescan-main', 'reset-index']) $(id).disabled = !active;
    const platform = ['ChatGPT', 'Gemini'].includes(status?.platformName) ? status.platformName : C.platformName(status?.platform);
    const coverage = !status ? (connected == null ? '连接中' : '未连接')
      : !active ? '已关闭' : history.complete ? '已索引当前分支' : '随页更新';
    $('status-dot').classList.toggle('connected', active);
    $('status-dot').title = t(coverage);
    let detail = '';
    if (status) {
      const total = history.indexed ?? status.loaded ?? 0;
      const title = active ? (platform === '当前页面' ? '当前对话已就绪' : '{platform} 对话已就绪')
        : (platform === '当前页面' ? '时间轴已关闭' : '{platform} 时间轴已关闭');
      statusText('status-title', t(title, {platform}));
      statusText('total-count', total.toLocaleString(I.resolve(settings.language || 'auto')));
      const breakdown = t('{users} 条提问 · {assistants} 条回复', {users:status.users || 0, assistants:status.assistants || 0});
      const metrics = card.querySelector('.metrics');
      metrics.title = breakdown;
      metrics.setAttribute('aria-description', breakdown);
      if (!active) detail = settings.enabled && settings[status.platform+'Enabled'] === false
        ? '请在高级与数据中打开本站开关。' : '打开右上角开关，恢复对话导航。';
      else if (history.stage === 'loading') detail = '正在后台加载当前对话历史…';
      else if (history.stage === 'partial') detail = '已索引部分历史 · 点击节点定位';
      statusText('diagnostics', JSON.stringify({...status.diagnostics, history, navigation:status.navigation, refresh:status.refresh}, null, 2));
    } else {
      statusText('status-title', t(connected == null ? '正在连接页面' : '打开对话'));
      statusText('total-count', '');
      statusText('diagnostics', t(connected == null ? '暂无页面诊断' : '尚未连接到 ChatGPT 或 Gemini 内容脚本。设置仍可保存。'));
    }
    statusText('status-detail', detail ? t(detail) : '');
    $('status-detail').hidden = !detail;
  }
  function selectTab(name, focus = false) {
    for (const id of ['general', 'advanced']) {
      const tab = $('tab-' + id), selected = id === name;
      tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1; $(id).hidden = !selected;
    }
    document.querySelector('main').scrollTop = 0;
    if (document.documentElement.dataset.view === 'page') window.scrollTo(0, 0);
    if (focus) $('tab-' + name).focus();
  }
  for (const name of ['general', 'advanced']) {
    $('tab-' + name).addEventListener('click', () => selectTab(name));
    $('tab-' + name).addEventListener('keydown', event => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault(); selectTab(event.key === 'Home' ? 'general' : event.key === 'End' ? 'advanced' : name === 'general' ? 'advanced' : 'general', true);
      }
    });
  }
  async function send(type) {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
    if (!tab?.id) throw new Error(t('没有可用的标签页。'));
    return await chrome.tabs.sendMessage(tab.id, {type});
  }
  let requestId = 0;
  async function updateStatus(type = 'GTN_STATUS') {
    if (statusBusy && type === 'GTN_STATUS') return;
    const id = ++requestId;
    statusBusy = true;
    try {
      const status = await send(type);
      if (id !== requestId) return;
      if (!status?.ok) throw new Error('not ready');
      lastStatus = status; connected = true;
    } catch {
      if (id !== requestId) return;
      lastStatus = null; connected = false;
      if (type !== 'GTN_STATUS') notify('请刷新当前 ChatGPT 或 Gemini 页面后重试。');
    } finally {
      if (id === requestId) { statusBusy = false; renderStatus(); applyTheme(); }
    }
    return connected;
  }
  async function rescan(event) {
    const button = event.currentTarget;
    if (button.hasAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    try {
      if (await updateStatus('GTN_RESCAN')) notify('已重新识别');
    } finally { button.removeAttribute('aria-busy'); }
  }
  async function save(key, value) {
    const safe = C.normalizeSettings({...settings, [key]:value})[key];
    try {
      showSaveState('正在保存…');
      await chrome.storage.local.set({[C.SETTING_PREFIX + key]:safe});
      data[C.SETTING_PREFIX + key] = safe; populate();
      showSaveState('已保存');
      setTimeout(() => void updateStatus(), 180);
    } catch { showSaveState(); populate(); notify('保存失败，请重开设置面板，或检查扩展存储空间。', true); }
  }
  for (const key of ['enabled', 'showPreview', 'keyboard', 'chatgptEnabled', 'geminiEnabled']) $(key).addEventListener('change', event => void save(key, event.target.checked));
  for (const key of ['theme', 'side', 'language']) $(key).addEventListener('change', event => void save(key, event.target.value));
  for (const key of ['customUserSelector', 'customAssistantSelector']) {
    $(key).addEventListener('input', () => dirtySelectors.add(key));
    $(key).addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault(); $('save-selectors').click();
      }
    });
  }
  $('includeAssistant').addEventListener('change', event => void save('includeAssistant', event.target.value === 'true'));
  $('open-directory').addEventListener('click', async () => {
    try {
      if (!(await send('GTN_OPEN'))?.ok) throw new Error('not ready');
      window.close();
    } catch { notify('请刷新当前 ChatGPT 或 Gemini 页面后重试。'); }
  });
  $('rescan-main').addEventListener('click', rescan);
  $('reset-index').addEventListener('click', () => {
    if (confirm(t('清空本页内存索引，只重新记录网页当前挂载的消息？不会删除聊天或收藏。'))) void updateStatus('GTN_RESET_INDEX');
  });
  $('open-settings-page').addEventListener('click', async () => {
    try { await chrome.runtime.openOptionsPage(); } catch { notify('请在浏览器扩展管理页面打开“扩展选项”。'); }
  });
  if (document.documentElement.dataset.view === 'page') $('open-settings-page').hidden = true;
  $('rescan').addEventListener('click', rescan);
  $('save-selectors').addEventListener('click', async () => {
    const pairs = {};
    for (const key of ['customUserSelector', 'customAssistantSelector']) {
      const selector = $(key).value.trim();
      try { if (selector) document.createDocumentFragment().querySelector(selector); }
      catch { notify(key === 'customUserSelector' ? '用户消息选择器语法无效，未保存。' : '助手消息选择器语法无效，未保存。', true); $(key).focus(); return; }
      pairs[C.SETTING_PREFIX + key] = selector;
    }
    try { await chrome.storage.local.set(pairs); Object.assign(data, pairs); dirtySelectors.clear(); populate(); notify('选择器已保存。'); setTimeout(() => void updateStatus('GTN_RESCAN'), 200); }
    catch { notify('选择器保存失败。', true); }
  });
  function downloadJSON(name, object) {
    const blob = new Blob([JSON.stringify(object, null, 2)], {type:'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = name;
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  const dateStamp = () => new Date().toISOString().slice(0, 10);
  $('export-diagnostics').addEventListener('click', () => {
    const safeSettings = {...settings}; delete safeSettings.customUserSelector; delete safeSettings.customAssistantSelector;
    downloadJSON('conversation-timeline-diagnostics-' + dateStamp() + '.json', {
      format:'gpt-timeline-next-diagnostics', version:C.VERSION, createdAt:new Date().toISOString(),
      settings:safeSettings, hasCustomUserSelector:!!settings.customUserSelector, hasCustomAssistantSelector:!!settings.customAssistantSelector,
      page:lastStatus, privacy:t('不含对话正文、搜索词、会话URL或消息ID。')
    }); notify('诊断已导出，不含聊天正文或会话编号。');
  });
  $('export-bookmarks').addEventListener('click', async () => {
    try {
      const latest = await chrome.storage.local.get(null);
      const entries = Object.entries(latest)
        .filter(([key, value]) => C.isStarKey(key) && Number.isFinite(value?.savedAt) && value.savedAt > 0)
        .map(([key, value]) => [key, {version:1, savedAt:value.savedAt}]);
      downloadJSON('conversation-timeline-bookmarks-' + dateStamp() + '.json', {format:'gpt-timeline-next-bookmarks', version:1, createdAt:new Date().toISOString(), entries});
      notify('已导出 {count} 条收藏标记，不含消息正文。', false, {count:entries.length});
    } catch { notify('收藏导出失败。', true); }
  });
  $('import-bookmarks').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async event => {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('备份文件不能大于 5 MB。');
      const entries = C.validateBackup(JSON.parse(await file.text()), settings.language), count = Object.keys(entries).length;
      if (!confirm(t('将合并 {count} 条收藏标记，不删除已有收藏。是否继续？', {count}))) return;
      const existing = await chrome.storage.local.get(Object.keys(entries));
      const fresh = Object.fromEntries(Object.entries(entries).filter(([key]) => !Object.hasOwn(existing,key)));
      if (Object.keys(fresh).length) await chrome.storage.local.set(fresh);
      notify('已导入 {count} 条收藏标记。', false, {count:Object.keys(fresh).length});
    } catch (error) {
      const key = error instanceof SyntaxError ? 'JSON 文件格式无效。' : backupErrors.find(key => t(key) === error.message) || error.message;
      notify('导入失败：{error}', true, {error:key});
    }
    finally { event.target.value = ''; }
  });
  $('clear-bookmarks').addEventListener('click', async () => {
    if (!confirm(t('清空所有星标、标题、标签、地址和摘录？此操作无法撤销。'))) return;
    try {
      const latest = await chrome.storage.local.get(null), keys = Object.keys(latest).filter(C.isStarKey);
      if (keys.length) await chrome.storage.local.remove(keys);
      notify('所有持久收藏标记已清空；临时会话的内存收藏在关闭页面后消失。');
    } catch { notify('清空收藏失败。', true); }
  });
  for (const key of ['selection','progress']) $(key).addEventListener('change',async event => {
    try {
      await chrome.storage.local.set({['gtn:reader:'+key]:event.target.checked});
      showSaveState('已保存');
    } catch { populate(); notify('本地保存失败，请检查存储空间。',true); }
  });
  for (const [action,prefix,label] of [
    ['clear-notes','gtn:mark:','清空所有本机标注与批注？收藏不受影响。'],
    ['clear-progress','gtn:progress:','清空所有手动阅读位置？收藏不受影响。']
  ]) $(action).addEventListener('click',async () => {
    if (!confirm(t(label))) return;
    try {
      const current = await chrome.storage.local.get(null);
      const keys = Object.keys(current).filter(key => key.startsWith(prefix));
      if (keys.length) await chrome.storage.local.remove(keys);
      notify('已清空');
    } catch { notify('本地保存失败，请检查存储空间。',true); }
  });
  $('reset-settings').addEventListener('click', async () => {
    if (!confirm(t('恢复默认设置？不会删除收藏。'))) return;
    try {
      const defaults = {...C.settingsToStorage(C.DEFAULTS),'gtn:reader:selection':true,'gtn:reader:progress':true}; await chrome.storage.local.set(defaults);
      Object.assign(data, defaults); dirtySelectors.clear(); populate(); notify('已恢复默认设置，收藏未受影响。'); setTimeout(() => void updateStatus(), 200);
    }
    catch { notify('恢复设置失败。', true); }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(changes)) { if (change.newValue === undefined) delete data[key]; else data[key] = change.newValue; }
    populate();
    if (updateNotice && changes[GTNextUpdates.AVAILABLE]) void updateNotice.refresh();
  });
  (async () => {
    $('version').textContent = 'v' + (chrome.runtime.getManifest?.().version || C.VERSION);
    try { data = await chrome.storage.local.get(null); populate(); }
    catch { translate(); notify('无法读取扩展存储。', true); }
    void updateNotice?.refresh(true);
    await updateStatus();
  })();
  const polling = setInterval(() => { if (!document.hidden) void updateStatus(); }, 1000);
  document.addEventListener('visibilitychange',() => { if (!document.hidden) void updateStatus(); });
  window.addEventListener('languagechange', () => { if (settings.language === 'auto') translate(); });
  window.addEventListener('pagehide', () => { updateNotice?.destroy(); clearInterval(polling); clearTimeout(noticeTimer); clearTimeout(savingTimer); });
})();
