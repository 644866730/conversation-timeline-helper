/* Current conversation controller. Named bookmarks and excerpts are managed by the extension library page. */
(function () {
  'use strict';
  const C = globalThis.GTNextCore, A = globalThis.GTNextAdapter, I = globalThis.GTNextI18n;
  if (!C || !A || !I || !globalThis.chrome?.storage?.local || window.top !== window) return;
  globalThis.__GTNextInstance?.destroy();
  const refreshPosition = globalThis.GTNextRefreshPosition;
  const refreshScope = refreshPosition && C.scopeFromURL(refreshPosition.initialURL);
  function sameRefreshConversation(url) {
    return !!refreshScope?.persistent && C.scopeFromURL(url).key === refreshScope.key;
  }
  let uiLanguage = I.resolve('auto'), toastMessage = null;
  const t = (key, values = {}) => I.t(key, values, uiLanguage);

  const paths = {
    timeline: 'M7 12V8a4 4 0 0 1 4-4h6l3-1-.9 2.7A4.5 4.5 0 0 1 16 13H8m9 0v3a4 4 0 0 1-4 4H7l-3 1 .9-2.7A4.5 4.5 0 0 1 8 11h2',
    list: 'M9 6h11M9 12h11M9 18h11M4 6h.2M4 12h.2M4 18h.2',
    up: 'm5.5 15 6.5-6 6.5 6', down: 'm5.5 9 6.5 6 6.5-6',
    close: 'm6 6 12 12M18 6 6 18', search: 'm16 16 4.5 4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
    star: 'm12 3 2.8 5.6 6.2.9-4.5 4.4 1 6.1-5.5-2.9L6.5 20l1-6.1L3 9.5l6.2-.9Z',
    refresh: 'M20.5 5v5h-5M3.5 19v-5h5M4.5 9a8 8 0 0 1 13.6-3.2l2.4 2.7m-17 7 2.4 2.7A8 8 0 0 0 19.5 15',
    first: 'M4 4h16m-8 16V9m-5 5 5-5 5 5', last: 'M4 20h16m-8-16v11m-5-5 5 5 5-5',
    info: 'M12 11v5.5M12 7.5h.1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    back: 'm8 4-5 5 5 5M3 9h12a5 5 0 0 1 0 10h-4',
    bookmark: 'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',
    more: 'M5 12h.2M12 12h.2M19 12h.2',
    copy: 'M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM16 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1',
    reply: 'M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9l-5 4v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm3 5h8m-8 3h5',
    add: 'M5 12h14M12 5v14',
    check: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
    pin: 'M8 3h9l-1 3v5l3 3v1H5v-1l3-3V6L7 3Zm4 12v6',
    compare: 'M4 4h16v16H4zM12 4v16M7 9h2m-2 4h2m6-4h2m-2 4h2',
    document: 'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4',
    chevron: 'm14.5 5-7 7 7 7',
    download: 'M12 3v11m-4.5-4.5L12 14l4.5-4.5M4 15.5V20h16v-4.5'
  };
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('d', paths[name] || paths.list);
    svg.append(path); return svg;
  }
  function button(action, title, name, className = 'icon-button') {
    const node = el('button', className); node.type = 'button'; node.dataset.action = action;
    node.title = title; node.setAttribute('aria-label', title);
    if (name) node.append(icon(name));
    return node;
  }
  const host = el('div'); host.id = C.HOST_ID; host.dataset.version = C.VERSION;
  // Remove only our previous host after extension reload; never change ChatGPT's message nodes.
  document.getElementById(C.HOST_ID)?.remove();
  const shadow = host.attachShadow({mode: 'open'});
  const style = el('style'); style.textContent = globalThis.GTNextCSS; shadow.append(style);
  // The compact launcher exposes the optional directory without changing rail geometry.
  const launcher = button('toggle', '打开消息目录 · Alt+Shift+T', 'list', 'directory-launcher');
  launcher.append(el('span', '', '目录'));
  launcher.setAttribute('aria-expanded', 'false'); launcher.setAttribute('aria-controls', 'gtn-panel');
  const widget = el('nav', 'chatgpt-timeline-bar widget');
  const sitePlatform = () => C.platformFromURL(location.href) === 'unknown' ? A.platform() : C.platformFromURL(location.href);
  const siteName = () => C.platformName(sitePlatform());
  widget.setAttribute('aria-label', siteName() + ' 对话时间轴');
  const track = el('div', 'timeline-track track');
  const markers = el('div', 'timeline-track-content markers');
  track.append(markers); widget.append(track);
  const panel = el('section', 'panel'); panel.id = 'gtn-panel'; panel.hidden = true;
  panel.setAttribute('aria-label', '消息目录');
  const panelHeader = el('header', 'panel-header'), brand = el('div', 'brand-icon'); brand.append(icon('timeline'));
  const title = el('div', 'title', '对话导航');
  panelHeader.append(brand, title);
  const searchWrap = el('div', 'search-wrap'), search = el('input', 'search-input');
  search.type = 'search'; search.placeholder = '搜索消息或序号'; search.autocomplete = 'off';
  search.maxLength = 300; search.setAttribute('aria-label', '搜索本页已加载过的消息');
  const clearSearch = button('clear-search', '清空搜索', 'close', 'icon-button clear-search'); clearSearch.hidden = true;
  searchWrap.append(icon('search'), search, clearSearch);
  const filterRow = el('div', 'filter-row'), scopeSelect = el('select', 'scope-select');
  scopeSelect.setAttribute('aria-label', '显示消息范围');
  for (const [value, label] of [['user', '只看我的提问'], ['all', '提问与回复']]) {
    const option = el('option', '', label); option.value = value; scopeSelect.append(option);
  }
  const assistantOption = el('option'); assistantOption.value = 'assistant'; assistantOption.hidden = true;
  const followOption = el('option'); followOption.value = 'rail'; followOption.hidden = true;
  scopeSelect.append(assistantOption,followOption);
  const starFilter = button('filter-stars', '仅看收藏', 'star', 'star-filter'); starFilter.append(el('span', '', '收藏'));
  starFilter.setAttribute('aria-pressed', 'false');
  const resultCount = el('span', 'result-count', '0 条');
  const exportListButton = button('export-list', '导出', 'download');
  const filterSummary = el('div', 'filter-summary');
  const compactCount = el('span','compact-count'); compactCount.setAttribute('aria-hidden','true');
  filterSummary.append(resultCount, compactCount, exportListButton);
  filterRow.append(scopeSelect, starFilter, filterSummary);
  const list = el('div', 'message-list'); list.setAttribute('role', 'list'); list.setAttribute('aria-label', '当前消息');
  const nearbyBar = el('div', 'nearby-bar'); nearbyBar.hidden = true;
  nearbyBar.setAttribute('role','group'); nearbyBar.setAttribute('aria-label','密集节点精确选择');
  const nearbyLabel = el('span', 'nearby-label'); nearbyLabel.setAttribute('aria-live','polite');
  const nearbyPrevious = button('nearby-previous', '前一组附近消息', 'up');
  const nearbyNext = button('nearby-next', '后一组附近消息', 'down');
  const nearbyExit = button('nearby-exit', '退出附近消息，恢复当前显示范围', null, 'text-button'); nearbyExit.textContent = '退出附近';
  nearbyBar.append(nearbyLabel, nearbyPrevious, nearbyNext, nearbyExit);
  const footer = el('footer', 'panel-footer'), footerActions = el('div', 'footer-actions');
  const readingActions = el('div', 'reading-actions');
  const returnButton = button('return-reading', '返回刚才的阅读位置', 'back', 'icon-button return-reading');
  returnButton.disabled = true;
  const readingPosition = el('span', 'reading-position');
  const firstButton = button('first', '跳到第一条消息', 'first');
  const lastButton = button('last', '跳到最后一条消息', 'last');
  const infoButton = button('info', '识别状态与快捷键', 'info'); infoButton.setAttribute('aria-expanded', 'false');
  const rescan = button('rescan', '重新识别当前页面', 'refresh');
  const headerActions = el('div','header-actions');
  headerActions.append(rescan,infoButton,button('close', '收起目录 · Esc', 'close'));
  panelHeader.append(headerActions);
  const diagnosticsBox = el('div', 'diagnostics'); diagnosticsBox.hidden = true;
  const exportButton = button('export-markdown', '导出对话', 'download', 'text-button'); exportButton.append(el('span','','导出对话'));
  const exportActions = el('div','export-actions'), formatPicker = el('fieldset','export-formats');
  formatPicker.hidden = !globalThis.GTNextPDF; // Standalone demos only emulate Markdown downloads.
  const formatLabel = el('legend','','导出格式'); formatPicker.append(formatLabel);
  for (const format of ['Markdown','PDF']) {
    const label = el('label'), radio = el('input');
    radio.type = 'radio'; radio.name = 'gtn-export-format'; radio.value = format;
    radio.checked = format === 'Markdown'; label.append(radio,el('span','',format)); formatPicker.append(label);
  }
  exportActions.append(formatPicker,exportButton);
  footerActions.append(firstButton,lastButton,readingPosition);
  readingActions.append(footerActions,returnButton);
  const footnote = el('div', 'footnote'); footnote.hidden = true;
  const historyLine = el('div', 'history-line'), historyLabel = el('span', '', '随页面加载自动更新');
  historyLine.setAttribute('role','status'); historyLine.append(historyLabel);
  footer.append(readingActions, exportActions, diagnosticsBox, footnote);
  panel.append(panelHeader, historyLine, searchWrap, filterRow, nearbyBar, list, footer);
  const updateNotice = globalThis.GTNextUpdateNotice?.mount({before:historyLine,t,launcher,focusAfter:()=>search});
  const navigationNotice = el('div','navigation-notice'); navigationNotice.hidden = true;
  navigationNotice.setAttribute('role','status'); navigationNotice.setAttribute('aria-live','polite');
  const navigationLabel = el('span','navigation-label');
  const navigationCancel = button('cancel-jump','取消定位',null,'navigation-control'); navigationCancel.textContent = '取消';
  const navigationRetry = button('retry-jump','重试网页定位',null,'navigation-control'); navigationRetry.textContent = '重试'; navigationRetry.hidden = true;
  navigationNotice.append(navigationLabel,navigationRetry,navigationCancel);

  const tooltip = el('div', 'timeline-tooltip tooltip'); tooltip.id = 'gtn-preview';
  tooltip.setAttribute('role', 'tooltip'); tooltip.setAttribute('aria-hidden', 'true'); tooltip.hidden = true;
  const tooltipMeasure = el('div', 'timeline-tooltip timeline-tooltip-measure');
  tooltipMeasure.setAttribute('aria-hidden', 'true');
  const toastBox = el('div', 'toast'); toastBox.setAttribute('role', 'status'); toastBox.setAttribute('aria-live', 'polite'); toastBox.hidden = true;
  const focusRing = el('div', 'focus-ring'); focusRing.hidden = true;
  shadow.append(launcher, widget, panel, tooltip, tooltipMeasure, toastBox, focusRing, navigationNotice);
  (document.body || document.documentElement).append(host);

  let data = {}, settings = {...C.DEFAULTS}, items = [], railItems = [], filtered = [], activeKey = '', panelOpen = false;
  let itemByKey = new Map(), promotedStars = null;
  function bookmarkScope() {
    const current = C.scopeFromURL(location.href);
    return chrome.extension?.inIncognitoContext ? {...current,persistent:false,private:true} : current;
  }
  let query = '', starredOnly = false, route = C.routeFromURL(location.href), scope = bookmarkScope();
  let diagnostics = {adapter: '初始化', counts: {}, errors: []}, blocked = new Map();
  let scrollRoot = document.scrollingElement, positions = [], renderSignature = '', railSignature = '', starRevision = 0;
  let selectedLanding = null;
  const returnHistory = [], forwardHistory = [];
  let resultRole = 'all', searchRole = 'all', starRole = 'all', readingTools;
  const expandedOutlines = new Set(), exportURLs = new Set();
  let nearbyKey = '';
  const NEARBY_SIZE = 10;
  let scanTimer = 0, frame = 0, toastTimer = 0, ringFrame = 0, routeTimer = 0, destroyed = false, pausedFollowUntil = 0;
  let lastSafetyScan = 0, scanCount = 0, lastScanMs = 0, storageError = false, renderEpoch = 0;
  let pressTimer = 0, pressOrigin = null, pressedNode = null, heldMarker = null;
  let previewTimer = 0, previewFrame = 0, previewNode = null;
  let timelineLayout = {height: 0, y: [], ratios: [], normalized: [], diameters: []};
  let activity = 0, navigationKey = '', navigationName = '', navigationRestore = null, navigationSection = null, scrollDirection = 'newer', lastScrollPosition = null, lastScrollRoot = null;
  let previewGuard = null;
  const Index = globalThis.GTNextLoadedIndex, loadedIndex = Index.create();
  const THREAD_BUS = 'gtn-chat-thread-v1';
  let thread = [], liveThread = [], threadRevision = 0, threadSignature = '', threadRequest, threadTimer = 0, threadReadAfter = 0;
  let historyRead = null;
  const navigator = globalThis.GTNextNavigation.create({
    items: () => items, scan: scanNow, route: () => C.routeFromURL(location.href),
    platform: sitePlatform,
    enabled: () => settings.enabled && !destroyed && !previewGuard?.blocked,
    motion: () => sitePlatform() === 'chatgpt' && !reducedMotion.matches,
    direction: sign => { scrollDirection = sign < 0 ? 'older' : 'newer'; },
    progress: updateNavigationStatus
  });

  const ephemeralStars = new Set(), busyStars = new Set(), listeners = [];
  const darkPreference = window.matchMedia('(prefers-color-scheme: dark)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const rowMap = new Map(), markerNodes = [];
  let paintedMarker, paintedRow;
  function on(target, type, callback, options) {
    target.addEventListener(type, callback, options);
    listeners.push(() => target.removeEventListener(type, callback, options));
  }
  function toast(message, values = {}) {
    if (!settings.enabled || destroyed) return;
    toastMessage = {message,values,messageKey:message === '已定位到{name}' && railItems.some(item => item.key === navigationKey) ? navigationKey : ''};
    toastBox.classList.toggle('toast-node',!!toastMessage.messageKey);
    toastBox.style.removeProperty('left'); toastBox.style.removeProperty('top');
    toastBox.textContent = t(message,values); toastBox.hidden = false;
    updateToastPosition();
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastBox.hidden = true; }, 3000);
  }
  function updateToastPosition() {
    if (toastBox.hidden || !toastMessage?.messageKey) return;
    const node = markerNodes.find(marker => marker?.dataset.key === toastMessage.messageKey);
    if (!settings.enabled || !node?.isConnected || widget.hidden) { toastBox.hidden = true; return; }
    const rect = node.getBoundingClientRect(), pad = 8, gap = 12;
    const width = toastBox.offsetWidth, height = toastBox.offsetHeight;
    // Prefer the target dot's left side; left docking uses the available inward side.
    const left = rect.left - gap - width >= pad ? rect.left - gap - width : rect.right + gap;
    toastBox.style.left = C.clamp(Math.round(left),pad,Math.max(pad,innerWidth-width-pad)) + 'px';
    toastBox.style.top = C.clamp(Math.round(rect.top+rect.height/2-height/2),pad,Math.max(pad,innerHeight-height-pad)) + 'px';
  }
  let readerTookControl = false;
  function cancelManualNavigation() {
    readerTookControl = true;
    readingTools?.clearFlash();
    refreshPosition?.cancel('manual-input');
    cancelNavigation('user');
  }
  function cancelNavigation(reason) {
    activity++; navigator.cancel(reason);
    if (toastMessage?.messageKey) toastBox.hidden = true;
    navigationNotice.hidden = true;
  }
  function bookmarkKeys(item) {
    return [item.key, ...(item.aliases || []).filter(k => k !== item.key && itemByKey.get(k) === item)];
  }
  function starred(item) {
    return bookmarkKeys(item).some(k => ephemeralStars.has(k) || (scope.persistent && !!data[C.starKey(scope,k)]));
  }
  function historySummary() {
    return t(thread.length ? '已索引 {count} 条 · 网页当前挂载 {mounted} 条' : '已加载过 {count} 条 · 网页当前挂载 {mounted} 条',
      {count:items.length,mounted:items.filter(m=>m.target?.isConnected).length});
  }
  function updateHistoryLine() {
    const status = historyRead?.stage;
    // Show coverage only when an incomplete index affects the current result.
    const summary = t('已加载 {count} 条消息 · 仅当前对话',{count:items.length});
    historyLine.hidden = status !== 'partial' && status !== 'loading';
    const label = historyLine.hidden ? summary : t(historyNote());
    if (historyLabel.textContent !== label) historyLabel.textContent = label;
    historyLine.dataset.state = historyRead?.stage || 'ready';
  }
  function historyNote() {
    if (historyRead?.stage === 'loading') return '正在后台加载当前对话历史…';
    if (historyRead?.stage === 'partial') return '已索引部分历史 · 点击节点定位';
    return thread.length ? '已索引当前分支 · 点击节点定位' : '仅已加载消息 · 点击节点才自动翻页定位';
  }
  function updateNavigationStatus(status) {
    returnButton.disabled = !returnHistory.length || status.stage === 'locating';
    navigationNotice.hidden = !['locating','failed'].includes(status.stage);
    navigationRetry.hidden = status.stage !== 'failed';
    navigationCancel.textContent = t(status.stage === 'failed' ? '关闭' : '取消');
    navigationCancel.setAttribute('aria-label',t(status.stage === 'failed' ? '关闭提示' : '取消定位'));
    navigationCancel.title = navigationCancel.getAttribute('aria-label');
    const item = findItem(navigationKey);
    navigationName = item ? describe(item) : navigationName;
    navigationLabel.textContent = status.stage === 'failed' ? t('网页暂未恢复目标消息，请重试。') :
      t('正在定位{name}…{paging}',{name:navigationName,paging:status.method === 'direct' ? '' : t(' 自动换页中')});
    if (status.stage === 'cancelled') requestPositionUpdate();
  }
  function applyLanguage() {
    uiLanguage = I.resolve(settings.language);
    host.lang = uiLanguage;
    updateNotice?.sync(data,settings.enabled);
    widget.setAttribute('aria-label',t('{site} 对话时间轴',{site:siteName()}));
    const texts = [[launcher.querySelector('span'),'目录'],[title,'对话导航'],[starFilter.querySelector('span'),'收藏'],
      [nearbyExit,'退出附近'],[exportButton.querySelector('span'),'导出对话'],[formatLabel,'导出格式'],[navigationRetry,'重试']];
    for (const [node,key] of texts) node.textContent = t(key);
    for (const [node,key] of [[panel,'消息目录'],[search,'搜索本页已加载过的消息'],[scopeSelect,'显示消息范围'],[list,'当前消息'],[nearbyBar,'密集节点精确选择']]) node.setAttribute('aria-label',t(key));
    for (const [node,key] of [[panelHeader.querySelector('[data-action="close"]'),'收起目录 · Esc'],[clearSearch,'清空搜索'],[starFilter,'仅看收藏'],
      [nearbyPrevious,'前一组附近消息'],[nearbyNext,'后一组附近消息'],[nearbyExit,'退出附近消息，恢复当前显示范围'],
      [returnButton,'返回刚才的阅读位置'],[firstButton,'跳到第一条消息'],[lastButton,'跳到最后一条消息'],[infoButton,'识别状态与快捷键'],
      [rescan,'重新识别当前页面'],[navigationRetry,'重试网页定位']]) { node.title=t(key); node.setAttribute('aria-label',t(key)); }
    search.placeholder=t('搜索消息或序号');
    scopeSelect.options[0].textContent=t('只看我的提问'); scopeSelect.options[1].textContent=t('提问与回复');
    if (toastMessage && !toastBox.hidden) {
      const target = toastMessage.messageKey && findItem(toastMessage.messageKey);
      toastBox.textContent=t(toastMessage.message,target ? {...toastMessage.values,name:describe(target)} : toastMessage.values);
      updateToastPosition();
    }
    updateNavigationStatus(navigator.status()); updateVisibility(); updateHistoryLine();
    renderSignature=''; railSignature='';
  }

  function updateTheme() {
    let theme = settings.theme;
    if (theme === 'auto') {
      const html = document.documentElement, body = document.body;
      const explicit = html.getAttribute('data-theme') || html.getAttribute('data-color-mode') || body?.getAttribute('data-theme') || body?.getAttribute('data-color-mode') ||
        document.querySelector('main, [role="main"]')?.closest('[data-theme]')?.getAttribute('data-theme');
      if (explicit === 'dark' || explicit === 'light') theme = explicit;
      else if (html.classList.contains('dark-theme') || body?.classList.contains('dark-theme')) theme = 'dark';
      else if (html.classList.contains('light-theme') || body?.classList.contains('light-theme')) theme = 'light';
      else if (html.classList.contains('dark') || body?.classList.contains('dark')) theme = 'dark';
      else if (html.classList.contains('light') || body?.classList.contains('light')) theme = 'light';
      else theme = darkPreference.matches ? 'dark' : 'light';
    }
    host.dataset.theme = theme; host.dataset.side = settings.side;
    updateToastPosition();
    // Keep the launcher and rail below native top actions; bottom remains 40px.
  }
  function updateVisibility() {
    widget.hidden = !settings.enabled || !railItems.length; panel.hidden = !settings.enabled || !panelOpen;
    launcher.hidden = !settings.enabled;
    launcher.setAttribute('aria-expanded', String(panelOpen && settings.enabled));
    const label = t(panelOpen ? '收起消息目录 · Alt+Shift+T' : '打开消息目录 · Alt+Shift+T');
    launcher.setAttribute('aria-label', settings.keyboard && settings.hotkeys.toggle ?
      label.replace('Alt+Shift+T',settings.hotkeys.toggle) : label.replace(/\s*[·—-]?\s*Alt\+Shift\+T/,'').trim());
    launcher.title = launcher.getAttribute('aria-label');
    if (!settings.enabled || !settings.showPreview) hidePreview();
  }
  function openPanel(open, focusSearch = false) {
    if (open) refreshPosition?.cancel('directory-opened');
    if (previewGuard?.check()) return;
    if (focusSearch) readingTools?.messages();
    if (!open) readingTools?.close();
    panelOpen = open; updateVisibility();
    if (open) {
      panel.classList.add('is-entering'); render();
      if (focusSearch) search.focus({preventScroll: true});
      void updateNotice?.refresh(true);
    }
    else { hidePreview(); if (shadow.activeElement && panel.contains(shadow.activeElement)) launcher.focus({preventScroll: true}); }
  }
  async function saveSetting(key, value) {
    if (!Object.hasOwn(C.DEFAULTS, key)) return;
    const safe = C.normalizeSettings({...settings, [key]: value})[key];
    try { await chrome.storage.local.set({[C.SETTING_PREFIX + key]: safe}); }
    catch {
      if (key === 'includeAssistant') scopeSelect.value = settings.includeAssistant ? 'all' : 'user';
      toast('设置保存失败；扩展更新后请刷新此页面。');
    }
  }
  function describe(item) { return t(item.role === 'user' ? '提问 {number}' : '回复 {number}',{number:item.roleOrdinal}); }
  function itemText(item, preview = false) {
    if (item.placeholder) return t(item.placeholder.key) + (item.placeholder.detail ? ' ' + item.placeholder.detail : '');
    return preview ? item.preview : item.text || item.preview;
  }
  // Only the index can witness a mounted anonymous row receiving its ID.
  // The alias alone would disappear on reload, or match a later identical prompt.
  async function rekeyStar(from, to) {
    if (from === to) return;
    if (ephemeralStars.delete(from)) ephemeralStars.add(to);
    if (!scope.persistent) return;
    const oldKey = C.starKey(scope,from), newKey = C.starKey(scope,to);
    const savedAt = data[oldKey]?.savedAt, originalRoute = route;
    if (!Number.isFinite(savedAt) || savedAt <= 0 || oldKey === newKey) return;
    try {
      // Confirm the original write. An unstar or failed initial save wins.
      const stored = await chrome.storage.local.get([oldKey,newKey]);
      if (destroyed || route !== originalRoute || stored[oldKey]?.savedAt !== savedAt || data[oldKey]?.savedAt !== savedAt) return;
      if (!stored[newKey] || stored[oldKey].details && !stored[newKey].details) {
        const value = {...stored[oldKey],savedAt:stored[newKey]?.savedAt || savedAt};
        await chrome.storage.local.set({[newKey]:value});
      } else if (stored[oldKey].details && JSON.stringify(stored[oldKey].details) !== JSON.stringify(stored[newKey].details)) {
        return; // Two independently edited bookmarks must not overwrite one another.
      }
      // Write first so a storage error never removes the only saved copy.
      if (data[oldKey]?.savedAt === savedAt) await chrome.storage.local.remove(oldKey);
    } catch {
      if (route === originalRoute) toast('收藏保存失败：请刷新页面，或检查扩展存储是否已满。');
    }
  }
  async function toggleStar(key, quiet = false) {
    const item = items.find(entry => entry.key === key);
    if (!item || busyStars.has(key)) return;
    const old = starred(item), scopeAtStart = {...scope}, keys = bookmarkKeys(item);
    const temporary = keys.filter(k => ephemeralStars.has(k));
    if (!scope.persistent || (temporary.length && !keys.some(k => data[C.starKey(scope,k)]))) {
      if (old) temporary.forEach(k => ephemeralStars.delete(k)); else ephemeralStars.add(key);
      starRevision++; render();
      if (!quiet) toast(old ? '已取消临时收藏' : scope.private ? '此窗口的收藏仅在本页有效。' : '当前会话没有稳定编号，收藏仅在本页有效。'); return;
    }
    busyStars.add(key);
    const storageKey = C.starKey(scope, key), oldValue = data[storageKey];
    const aliasKeys = keys.slice(1).map(k => C.starKey(scope, k));
    const oldAliases = Object.fromEntries(aliasKeys.filter(k => data[k]).map(k => [k, data[k]]));
    if (old && (oldValue?.details || Object.values(oldAliases).some(value => value.details)) &&
        !confirm(t('取消收藏也会删除它的标题、标签、地址和摘录。继续吗？'))) { busyStars.delete(key); return; }
    if (old) {
      temporary.forEach(k => ephemeralStars.delete(k));
      aliasKeys.forEach(k => delete data[k]);
    }
    if (old) delete data[storageKey]; else data[storageKey] = {version: 1, savedAt: Date.now()};
    starRevision++; render();
    try {
      if (old) await chrome.storage.local.remove([storageKey, ...aliasKeys]);
      else await chrome.storage.local.set({[storageKey]: data[storageKey]});
      if (!quiet && scopeAtStart.key === scope.key) toast(old ? '已取消收藏' : '已收藏，保存在此浏览器');
    } catch {
      if (oldValue) data[storageKey] = oldValue; else delete data[storageKey];
      Object.assign(data, oldAliases);
      if (scopeAtStart.key === scope.key) temporary.forEach(k => ephemeralStars.add(k));
      starRevision++; render(); toast('收藏保存失败：请刷新页面，或检查扩展存储是否已满。');
    } finally { busyStars.delete(key); }
  }
  function resetRoute(newRoute) {
    if (refreshPosition && !sameRefreshConversation(location.href)) refreshPosition.cancel('conversation-changed');
    // URL can change BEFORE React commits the next conversation. Ignore unchanged old nodes.
    // Both sites can keep the first prompt mounted while assigning a chat URL.
    const promoted = C.isConversationStart(sitePlatform(), route, newRoute);
    // A star created without a conversation ID is promised to stay in this
    // page only. Transfer it only to the same mounted prompt, never to storage.
    promotedStars = promoted && ephemeralStars.size ? new WeakMap(items
      .filter(m => m.target?.isConnected && bookmarkKeys(m).some(k => ephemeralStars.has(k)))
      .map(m => [m.target, {key:m.key,role:m.role,text:m.text}])) : null;
    selectedLanding = null;
    blocked = promoted ? new Map() : new Map(items.filter(item => item.target).map(item => [item.target, item.domSignature || item.signature]));
    activity++; navigator.reset(); previewGuard?.reset(); navigationNotice.hidden = true; navigationKey = ''; toastBox.hidden = true; loadedIndex.reset(); resetThread();
    readingTools?.reset(); resultRole = searchRole = starRole = 'all';
    forwardHistory.length = 0; returnHistory.length = 0; navigationRestore = null; navigationSection = null; returnButton.disabled = true;
    expandedOutlines.clear(); nearbyKey = '';
    route = newRoute; scope = bookmarkScope();
    items = []; railItems = []; filtered = []; positions = []; activeKey = ''; ephemeralStars.clear();
    scrollDirection = 'newer'; lastScrollPosition = null; lastScrollRoot = null; heldMarker = null; cancelPress();
    query = ''; search.value = ''; clearSearch.hidden = true; starredOnly = false;
    starFilter.setAttribute('aria-pressed', 'false'); renderSignature = ''; hidePreview();
    cancelAnimationFrame(ringFrame); focusRing.hidden = true; render();
  }
  function checkRoute() {
    const newRoute = C.routeFromURL(location.href);
    if (newRoute !== route) { resetRoute(newRoute); scheduleScan(80); return true; }
    return false;
  }
  function resetThread() {
    clearTimeout(threadTimer);
    A.invalidateTextCache();
    threadRequest?.finish?.();
    threadTimer = 0; threadReadAfter = 0; threadRevision = 0; threadSignature = '';
    stopHistory();
    liveThread = []; thread = []; threadRequest = null;
  }
  function stopHistory() {
    if (historyRead) {
      historyRead.controller.abort();
      clearTimeout(historyRead.timer);
      historyRead = null;
    }
  }
  function syncHistory(domItems) {
    const loader = globalThis.GTNextChatHistory;
    if (!loader || sitePlatform() !== 'chatgpt' || !/(?:^|\/)c\/[\w-]+$/.test(route)) return;
    const model = !!liveThread.length;
    // The model owns the live suffix, including optimistic and streaming turns. Its first
    // stable prompt is the join. With DOM only, verify the visible branch near its end.
    const item = model ? liveThread.find(m => m.role === 'user') :
      domItems.findLast(m => m.messageIds?.length || (m.role === 'user' && m.target?.closest('[data-turn-key]')));
    const anchor = item?.messageIds?.[0] || (model ? item?.navigationKeys?.[0] : item?.target?.closest('[data-turn-key]')?.dataset.turnKey);
    if (!anchor || !loader.messageURL(location.href, anchor)) return;
    const indexOfAnchor = list => list.findIndex(m => m.role === item.role && (m.messageIds.includes(anchor) ||
      (m.role === 'user' && m.navigationKeys.includes(anchor))));
    if (historyRead?.anchor === anchor && historyRead.model === model) {
      if (model && historyRead.live !== liveThread) {
        thread = historyRead.prefix.concat(liveThread);
        historyRead.live = liveThread;
      }
      return;
    }
    // A sliding window can start inside the verified branch. Retain only its proven
    // ancestors so editing a prompt or regenerating a reply drops the old suffix.
    const join = historyRead?.stage === 'complete' ? indexOfAnchor(thread) : -1;
    if (join >= 0 && !model && !historyRead.model) return;
    const prefix = model && join >= 0 ? thread.slice(0, join) : [];
    stopHistory();
    const state = {anchor, model, prefix, live:liveThread, route, controller:new AbortController(), attempts:0,
      timer:0, stage:model && join >= 0 ? 'complete' : 'loading'};
    historyRead = state;
    thread = model ? prefix.concat(liveThread) : [];
    if (state.stage === 'complete') return;
    const current = () => historyRead === state && !state.controller.signal.aborted && !destroyed &&
      settings.enabled && state.route === C.routeFromURL(location.href);
    async function read() {
      if (!current()) return;
      state.attempts++;
      const result = await loader.load(anchor, state.controller.signal, !model).catch(() => null);
      if (!current()) return;
      const earlier = Index.prepareThread(result?.messages), index = indexOfAnchor(earlier);
      if (index >= 0 && (result.complete || index >= state.prefix.length)) {
        state.prefix = earlier.slice(0, index);
        thread = model ? state.prefix.concat(liveThread) : earlier;
      }
      state.stage = index >= 0 && result.complete ? 'complete' : 'partial';
      if (state.stage === 'partial' && state.attempts < 3) state.timer = setTimeout(read, state.attempts === 1 ? 3000 : 15000);
      scheduleScan(0);
    }
    // Give the model snapshot priority to avoid fetching twice on initial mount.
    state.retry = () => {
      if (state.stage !== 'partial') return;
      clearTimeout(state.timer);
      state.stage = 'loading'; state.attempts = 0;
      state.timer = setTimeout(read, 0);
    };
    state.timer = setTimeout(read, model ? 0 : 550);
  }
  function queueThreadRead() {
    if (threadTimer || threadRequest?.finish || sitePlatform() !== 'chatgpt' || !/(?:^|\/)c\/[^/?]+$/.test(route)) return;
    threadTimer = setTimeout(() => {
      threadTimer = 0;
      if (destroyed || !settings.enabled || route !== C.routeFromURL(location.href)) return;
      readThread();
    }, Math.max(0, threadReadAfter - performance.now()));
  }
  function readThread(confirm = false) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
    const request = {id,route,deadline:Date.now() + 2400};
    threadRequest = request; threadReadAfter = performance.now() + 900;
    if (confirm) {
      request.confirmed = new Promise(resolve => {
        const timer = setTimeout(() => request.finish?.(),2400);
        request.finish = () => {clearTimeout(timer); request.finish = null; request.confirmed = null; resolve();};
      });
    }
    window.postMessage({bus:THREAD_BUS,type:'read',id,route,deadline:request.deadline,revision:confirm ? -1 : threadRevision},location.origin);
    return request.confirmed;
  }
  function receiveThread(event) {
    if (event.source !== window || event.origin !== location.origin || !threadRequest || !settings.enabled || destroyed) return;
    const m = event.data;
    if (m?.bus !== THREAD_BUS || m.type !== 'snapshot' || m.id !== threadRequest.id || m.route !== threadRequest.route ||
        route !== C.routeFromURL(location.href) || m.route !== route || Date.now() > threadRequest.deadline ||
        !Number.isSafeInteger(m.revision) || m.revision <= 0) return;
    threadRequest.finish?.(); threadRequest = null;
    const indexed = Index.prepareThread(m.messages);
    if (!indexed.length) return;
    threadRevision = m.revision;
    const signature = indexed.map(item => [item.signature, item.truncated, ...item.aliases, ...item.navigationKeys].join('|')).join('\n');
    if (signature === threadSignature && indexed.every((m,i) => m.markdown === liveThread[i]?.markdown &&
        m.parts.length === liveThread[i].parts.length && m.parts.every((p,n) =>
          p.text === liveThread[i].parts[n].text && p.ids.join(' ') === liveThread[i].parts[n].ids.join(' ')))) return;
    liveThread = indexed; threadSignature = signature;
    if (!historyRead) thread = indexed;
    scheduleScan(0);
  }
  function scheduleScan(delay = 260) {
    if (destroyed || scanTimer || !settings.enabled || (document.hidden && !/(?:^|\/)c\/[\w-]+$/.test(route))) return;
    scanTimer = setTimeout(() => { scanTimer = 0; scanNow(); }, delay);
  }
  function scanNow(refreshText = false) {
    if (destroyed || !settings.enabled) return;
    clearTimeout(scanTimer); scanTimer = 0;
    checkRoute();
    if (previewGuard?.check()) return;
    if (refreshText) A.invalidateTextCache();
    const start = performance.now();
    try {
      const result = A.collect(settings);
      const domItems = result.items.filter(item => blocked.get(item.target) !== item.signature);
      syncHistory(domItems);
      if (liveThread.length && !historyRead) thread = liveThread;
      observeScrollDirection();
      const promoted = new Map();
      const observed = loadedIndex.collect(domItems, {direction: scrollDirection, promoted});
      items = thread.length ? Index.mergeThread(thread, observed) : observed;
      if (promotedStars && domItems.length) {
        for (const m of items) {
          const before = promotedStars.get(m.target);
          if (before && before.role === m.role && (before.key === m.key || before.text === m.text)) ephemeralStars.add(m.key);
        }
        promotedStars = null;
      }
      navigator.record(items);

      // Reassign ordinals if the route was briefly displaying a mix of old and new nodes.
      const counts = {user: 0, assistant: 0};
      items.forEach((item, i) => { item.ordinal = i + 1; item.roleOrdinal = ++counts[item.role]; });
      diagnostics = {...result.diagnostics, users: counts.user, assistants: counts.assistant, domMessages: domItems.length,
        indexMode: thread.length ? 'active-branch' : 'loaded-only', remembered: items.length, ...loadedIndex.diagnostics(),
        textTruncated: items.reduce((sum, item) => sum + Number(!!item.truncated), 0)};
      if (blocked.size && items.length) {
        const stillBlocked = result.items.filter(item => blocked.get(item.target) === item.signature);
        if (!stillBlocked.length) blocked.clear();
      }
      render();
      for (const [from,to] of promoted) {
        const item = itemByKey.get(to);
        if (item?.target?.isConnected && itemByKey.get(from) === item) void rekeyStar(from,item.key);
      }
      updateGeometry(); updateActive(); updateTheme();
      if (!host.isConnected) (document.body || document.documentElement).append(host);
      queueThreadRead();
    } catch (error) {
      diagnostics.errors = [t('页面识别失败：{error}',{error:String(error?.name || 'Error')})];
      // Never log conversation data or full exception objects.
      updateDiagnostics();
    }
    lastScanMs = Math.round((performance.now() - start) * 10) / 10; scanCount++;
    lastSafetyScan = Date.now();
  }
  function updateDiagnostics() {
    diagnosticsBox.textContent = [t('识别器：{adapter}',{adapter:t(diagnostics.adapter)}),historySummary(),
      t('{users} 条提问 / {assistants} 条回复',{users:diagnostics.users||0,assistants:diagnostics.assistants||0}),
      t('页面挂载：{count} 条',{count:diagnostics.domMessages||0}),
      t(scope.persistent ? '收藏：此浏览器本地保存' : '收藏：临时会话，仅本页有效'),
      ...(settings.keyboard ? [settings.hotkeys.toggle && t('Alt+Shift+T：展开/收起目录').replace('Alt+Shift+T',settings.hotkeys.toggle),
        settings.hotkeys.search && settings.hotkeys.search+' · '+t('搜索消息或序号'),t('Alt+Shift+↑ / ↓：上一条/下一条')].filter(Boolean) : []),
      diagnostics.errors?.length ? diagnostics.errors.join('\n') : t('更多设置：浏览器工具栏的扩展图标')].join('\n');
  }
  function render() {
    if (previewGuard?.blocked) return;
    itemByKey = globalThis.GTNextNavigationCore.indexItems(items);
    railItems = items.filter(item => settings.includeAssistant || item.role === 'user');
    const nearbyStart = nearbyKey ? railItems.findIndex(item => item.key === nearbyKey) : -1;
    if (nearbyStart < 0) nearbyKey = '';
    const nearbyEnd = Math.min(railItems.length, nearbyStart + NEARBY_SIZE);
    // Browsing, searching and opening stars have independent scopes. A
    // temporary result filter must never write the rail preference.
    const searching = !!query.trim(), narrowed = searching || starredOnly;
    if (!searching) searchRole = 'all';
    if (!starredOnly) starRole = 'all';
    resultRole = starredOnly ? starRole : searching ? searchRole : settings.includeAssistant ? 'all' : 'user';
    const candidates = nearbyKey ? railItems.slice(nearbyStart,nearbyEnd) : narrowed ? items : railItems;
    const matches = candidates.filter(item => (!starredOnly || starred(item)) &&
      (!searching || C.matchesQuery(item,query,describe(item) + (item.placeholder ? ' ' + itemText(item) : ''))));
    const role = resultRole === 'rail' ? (settings.includeAssistant ? 'all' : 'user') : resultRole;
    filtered = narrowed && role !== 'all' ? matches.filter(item => item.role === role) : matches;
    nearbyBar.hidden = !nearbyKey;
    nearbyLabel.textContent = nearbyKey ? t('附近 {start}–{end} / {total}',{start:nearbyStart+1,end:nearbyEnd,total:railItems.length}) : '';
    nearbyPrevious.disabled = nearbyStart <= 0; nearbyNext.disabled = nearbyEnd >= railItems.length;
    title.title = t('{users} 条提问 · {assistants} 条回复',{users:diagnostics.users||0,assistants:diagnostics.assistants||0});
    resultCount.textContent = t('{count} 条',{count:filtered.length});
    compactCount.textContent = String(filtered.length);
    compactCount.title = resultCount.textContent;
    firstButton.disabled = lastButton.disabled = !filtered.length;
    exportButton.disabled = !items.length;
    exportButton.title = t('导出对话中的提问与回复（{count} 条已加载消息）',{count:items.length});
    exportButton.setAttribute('aria-label', exportButton.title);
    exportListButton.hidden = !query.trim() && !starredOnly && !nearbyKey && settings.includeAssistant;
    exportListButton.disabled = !filtered.length;
    exportListButton.title = t('导出当前列表的 {count} 条已加载消息为 {format}',{count:filtered.length,format:exportFormat()});
    exportListButton.setAttribute('aria-label', exportListButton.title);
    assistantOption.hidden = followOption.hidden = !narrowed;
    assistantOption.textContent = t('仅回复'); followOption.textContent = t('跟随时间轴');
    scopeSelect.value = resultRole;
    scopeSelect.title = t(narrowed ? '仅筛选当前结果，不改变时间轴' : '显示消息范围');
    scopeSelect.setAttribute('aria-label',scopeSelect.title);
    starFilter.setAttribute('aria-pressed', String(starredOnly));
    updateDiagnostics(); updateVisibility(); updateHistoryLine();
    const toolsSignature = readingTools.update(matches.length-filtered.length);
    const capacity = railItems.length; // One marker per message; no grouping.
    const nextRailSignature = uiLanguage + ':' + C.hash(railItems.map(item => item.key + ':' + item.preview + ':' + Number(starred(item))).join('\n'));
    const signature = toolsSignature + ':' + nextRailSignature + ':' + C.hash(railItems.map(item => item.signature || item.preview).join('\n')) + ':' + starRevision + ':' + capacity + ':' + query + ':' + starredOnly + ':' + panelOpen + ':' + nearbyKey + ':' + [...expandedOutlines].join('|') + ':' + C.hash(filtered.map(item => item.key).join('|'));
    if (signature === renderSignature) return;
    renderSignature = signature; renderEpoch++; cancelPress();
    const previewKey = previewNode?.dataset.key; hidePreview();
    const oldScroll = list.scrollTop;
    const focused = shadow.activeElement;
    const focusedKey = focused?.dataset?.key, focusedAction = focused?.dataset?.action, focusedHeading = Number(focused?.dataset?.heading);
    const fragment = document.createDocumentFragment(); rowMap.clear();
    const mixed = role === 'all';
    list.classList.toggle('single-role', !mixed);
    for (const item of panelOpen ? filtered : []) {
      const row = el('div', 'message-row'); row.dataset.role = item.role; row.setAttribute('role', 'listitem');
      const label = describe(item), excerpt = itemText(item,true);
      const go = button('goto', label + '：' + excerpt, null, 'message-link'); go.dataset.key = item.key;
      const meta = el('div', 'row-meta');
      // Keep the original question/reply number after filtering. Message ordinals
      // remain available to keyboard and pointer users without repeating a second index.
      meta.append(el('span', 'row-number', mixed ? label : String(item.roleOrdinal)));
      go.title = label + ' · #' + item.ordinal + '\n' + excerpt;
      go.setAttribute('aria-description', '#' + item.ordinal);
      const preview = el('div', 'row-preview');
      if (query.trim()) {
        const segments = C.queryPreview(item.placeholder ? {...item, text:itemText(item)} : item, query);
        for (const segment of segments) preview.append(segment.match ? el('mark', '', segment.text) : document.createTextNode(segment.text));
        go.setAttribute('aria-label', describe(item) + '：' + segments.map(segment => segment.text).join(''));
      } else preview.textContent = excerpt;
      go.append(meta, preview);
      const body = el('div','message-body'); body.append(go);
      const headingLinks = [], outline = item.outline || [];
      let outlineToggle = null;
      if (outline.length) {
        const expanded = expandedOutlines.has(item.key), id = 'outline-' + C.hash(item.key);
        outlineToggle = button('toggle-outline', t('展开或收起{name}的章节目录',{name:describe(item)}), null, 'outline-toggle');
        outlineToggle.dataset.key = item.key; outlineToggle.setAttribute('aria-expanded',String(expanded)); outlineToggle.setAttribute('aria-controls',id);
        outlineToggle.textContent = t(expanded ? '收起章节 · {count}' : '查看章节 · {count}',{count:outline.length});
        body.append(outlineToggle);
        if (expanded) {
          const headingList = el('div','outline-links'); headingList.id = id; headingList.setAttribute('role','group'); headingList.setAttribute('aria-label',t('{name}的章节',{name:describe(item)}));
          const minimum = Math.min(...outline.map(h => h.level));
          for (const heading of outline) {
            const link = button('heading', heading.text, null, 'heading-link'); link.textContent = heading.text;
            link.dataset.key = item.key; link.dataset.heading = String(heading.index);
            link.style.setProperty('--outline-depth',String(Math.min(3,heading.level - minimum)));
            headingLinks.push(link); headingList.append(link);
          }
          body.append(headingList);
        } else { const collapsed = el('div','outline-links'); collapsed.id = id; collapsed.hidden = true; body.append(collapsed); }
      }
      const star = button('star', t(starred(item) ? '取消收藏' : '收藏这条消息'), 'star', 'icon-button star-button');
      star.dataset.key = item.key; star.setAttribute('aria-pressed', String(starred(item)));
      row.append(body); readingTools.decorate(row,item,meta,body,star); fragment.append(row); rowMap.set(item.key, {row, go, star, outlineToggle, headingLinks});
    }
    if (!filtered.length) {
      const empty = el('div', 'empty'); empty.append(icon('timeline'));
      const hasItems = items.length > 0;
      const emptyStars = starredOnly && !searching && hasItems && !matches.length;
      const savedStars = scope.persistent && Object.keys(data).some(key => key.startsWith(C.STAR_PREFIX+scope.key+':'));
      if (emptyStars) {
        empty.append(el('strong','',t(savedStars || ephemeralStars.size ? '收藏可能尚未加载或不在当前分支。' : '当前对话还没有收藏。')));
      } else empty.append(el('strong', '', t(hasItems ? '没有符合条件的消息' : '还没有识别到消息')));
      if (hasItems && (searching || starredOnly || nearbyKey)) {
        const clear = button('reset-filters',t('清除筛选'),null,'reading-btn');
        clear.textContent = t('清除筛选'); empty.append(clear);
      } else if (!hasItems) {
        const retry = button('rescan-empty',t('重新识别当前页面'),'refresh','reading-btn');
        retry.append(el('span','',t('重新识别'))); empty.append(retry);
      }
      fragment.append(empty);
    }
    list.replaceChildren(fragment); list.scrollTop = oldScroll; readingTools.showCounter();
    if (focusedKey && rowMap.has(focusedKey)) {
      const row = rowMap.get(focusedKey);
      const target = focusedAction === 'row-more' ? row.row.querySelector('[data-action="row-more"]') :
        focusedAction === 'pick-round' ? row.row.querySelector('.round-check') : focusedAction === 'heading' ? row.headingLinks[focusedHeading] : focusedAction === 'toggle-outline' ? row.outlineToggle : row[focusedAction === 'star' ? 'star' : 'go'];
      target?.focus({preventScroll: true});
    }
    if (nextRailSignature !== railSignature) {
      railSignature = nextRailSignature;
      markerNodes.length = 0;
      markers.replaceChildren();
    }
    updateGeometry(); paintActive();
    const restoredPreview = markerNodes.find(node => node?.dataset.key === previewKey);
    if (restoredPreview) showPreview(restoredPreview);
  }
  function referenceY() { return A.scrollTop(scrollRoot) + Math.max(24, 94 - A.viewportTop(scrollRoot)); }
  function observeScrollDirection() {
    if (previewGuard?.blocked) return;
    const root = A.findConversationScroller(), value = A.scrollTop(root);
    if (root === lastScrollRoot && lastScrollPosition !== null && Math.abs(value - lastScrollPosition) > 2)
      scrollDirection = value < lastScrollPosition ? 'older' : 'newer';
    lastScrollPosition = value; lastScrollRoot = root;
  }
  function updateGeometry() {
    if (previewGuard?.blocked) return;
    const first = railItems.find(item => item.target?.isConnected);
    scrollRoot = first ? A.findScrollParent(first.target) : A.findConversationScroller();
    const y = A.scrollTop(scrollRoot), top = A.viewportTop(scrollRoot);
    positions = railItems.map(item => item.target?.isConnected ? item.target.getBoundingClientRect().top - top + y : NaN);
    const height = widget.clientHeight || Math.max(0, innerHeight - 164);
    if (height !== timelineLayout.height || markerNodes.length !== railItems.length) {
      timelineLayout = C.timelineGeometry(railItems, height);
      renderMarkerWindow();
    }
    updateToastPosition();
    previewGuard?.remember();
  }
  function renderMarkerWindow() {
    railItems.forEach((item, index) => {
      let node = markerNodes[index];
      if (!node) {
        node = button('marker', describe(item) + '：' + itemText(item,true), null, 'timeline-dot marker');
        node.removeAttribute('title'); node.dataset.group = String(index); node.dataset.key = item.key;
        node.dataset.role = item.role; node.dataset.targetTurnId = item.key;
        markers.append(node); markerNodes[index] = node;
      }
      node.classList.toggle('starred', starred(item)); node.classList.toggle('is-starred', starred(item));
      node.setAttribute('aria-pressed', String(starred(item)));
      if (!node.hasAttribute('tabindex')) node.tabIndex = -1;
      node.style.setProperty('--n', String(timelineLayout.normalized[index] || 0));
      node.style.setProperty('--marker-diameter', timelineLayout.diameters[index] + 'px');
      node.style.top = timelineLayout.y[index] + 'px';
    });
  }
  function markerForEvent(event) {
    const rect = widget.getBoundingClientRect();
    if (event.clientY >= rect.top && event.clientY <= rect.bottom) {
      return markerNodes[C.nearestIndex(timelineLayout.y, event.clientY - rect.top)];
    }
    return event.target.closest?.('.marker');
  }
  function paintActive() {
    const active = railItems.findIndex(item => item.key === activeKey);
    readingPosition.hidden = active < 0 || !!query.trim() || starredOnly || !!nearbyKey;
    readingPosition.textContent = active < 0 ? '' : (active + 1) + ' / ' + railItems.length;
    readingPosition.title = active < 0 ? '' : t('第 {current} / {total} 条 · 已加载',{current:active+1,total:railItems.length});
    const row = rowMap.get(activeKey), marker = markerNodes[active] || markerNodes[0];
    if (paintedRow && paintedRow !== row) {
      paintedRow.row.classList.remove('is-active'); paintedRow.go.removeAttribute('aria-current');
    }
    if (row) { row.row.classList.add('is-active'); row.go.setAttribute('aria-current', 'true'); }
    if (paintedMarker && paintedMarker !== marker) {
      paintedMarker.classList.remove('is-active', 'active');
      paintedMarker.removeAttribute('aria-current');
      paintedMarker.tabIndex = -1;
    }
    if (marker) {
      marker.classList.toggle('is-active', active >= 0);
      marker.classList.toggle('active', active >= 0);
      if (active >= 0) marker.setAttribute('aria-current', 'true'); else marker.removeAttribute('aria-current');
      marker.tabIndex = 0;
    }
    paintedRow = row; paintedMarker = marker;
  }
  // Several short messages can share exactly the same clamped landing.
  // Retain the clicked row for both highlighting and Back until the reader moves.
  function selectedAt(root) {
    if (!selectedLanding) return null;
    const selected = findItem(selectedLanding.key);
    if (selectedLanding.root === root && selected?.target?.isConnected && railItems.includes(selected)) {
      const rect = selected.target.getBoundingClientRect(), top = A.viewportTop(root);
      const y = A.scrollTop(root), offset = rect.top - top;
      const anchored = root.scrollHeight !== selectedLanding.height && Math.abs(offset - selectedLanding.offset) <= 3;
      if ((Math.abs(y - selectedLanding.top) <= 2 || anchored) && rect.bottom > top &&
          offset < (A.isDocumentScroller(root) ? innerHeight : root.clientHeight)) {
        if (anchored) selectedLanding.top = y;
        selectedLanding.height = root.scrollHeight;
        selectedLanding.offset = offset;
        return selected;
      }
    }
    selectedLanding = null;
    return null;
  }
  function updateActive() {
    if (previewGuard?.blocked || navigator.busy) return;
    if (!railItems.length || !scrollRoot) return;
    const selected = selectedAt(scrollRoot);
    if (selected) {
      if (activeKey !== selected.key) { activeKey = selected.key; paintActive(); }
      return;
    }
    const anchor = referenceY();
    let current;
    const bounds = A.scrollBounds(scrollRoot);
    const finishedRefresh = refreshPosition?.status().stage === 'done';
    if ((bounds.max - bounds.min > 4 || finishedRefresh) && Math.abs(A.scrollTop(scrollRoot) - bounds.max) <= 2 &&
        railItems.at(-1).target?.isConnected) {
      // At the true end, highlight the newest node allowed by the selected range.
      current = railItems.at(-1);
    } else if (railItems.some(item => !item.target?.isConnected)) {
      const viewportAnchor = A.viewportTop(scrollRoot) + anchor - A.scrollTop(scrollRoot);
      const live = items.filter(item => item.target?.isConnected);
      const candidate = live.filter(item => item.target.getBoundingClientRect().top <= viewportAnchor).at(-1) || live[0];
      current = candidate ? railItems.filter(item => item.ordinal <= candidate.ordinal).at(-1) || railItems[0] : null;
    } else current = railItems[C.activeIndex(positions, anchor)];

    if (!current || current.key === activeKey) return;
    activeKey = current.key; paintActive();
    if (panelOpen && !query && Date.now() > pausedFollowUntil && shadow.activeElement !== search && !panel.contains(shadow.activeElement)) {
      scrollListTo(current.key, false);
    }
  }
  function scrollListTo(key, force) {
    revealInList(rowMap.get(key)?.row, force);
  }
  function revealInList(node, force = false) {
    if (!node) return;
    const rect = node.getBoundingClientRect(), parent = list.getBoundingClientRect();
    if (force || rect.top < parent.top + 8 || rect.bottom > parent.bottom - 8) {
      list.scrollTop += rect.top - parent.top - list.clientHeight * .32;
    }
  }
  function requestPositionUpdate() {
    if (frame || destroyed || !settings.enabled) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (previewGuard?.blocked) return;
      if (!scrollRoot?.isConnected) updateGeometry();
      updateActive(); updateToastPosition();
    });
  }
  function findItem(key) { return itemByKey.get(key); }
  function readingPoint() {
    const root = scrollRoot?.isConnected ? scrollRoot : A.findConversationScroller();
    const top = A.viewportTop(root), anchor = Math.max(top + 24,94);
    const live = items.filter(item => item.target?.isConnected);
    const selected = selectedAt(root);
    const current = selected || live.findLast(item => item.target.getBoundingClientRect().top <= anchor) || live[0];
    return current ? {key: current.key, offset: current.target.getBoundingClientRect().top - top, selected:!!selected, route} : null;
  }
  async function jump(key, restore = null, section = null) {
    refreshPosition?.cancel('explicit-navigation');
    if (previewGuard?.check()) return;
    if (checkRoute()) { toast('会话正在切换，请稍后重新选择。'); return; }
    const item = findItem(key); if (!item) return;
    const origin = readingPoint();
    const fromBack = !!restore && shadow.activeElement === returnButton;
    let located = null;
    readingTools.clearFlash();
    selectedLanding = null;
    const epoch = ++activity, routeAtStart = route;
    navigationKey = item.key; navigationName = describe(item); navigationRestore = restore; navigationSection = section;
    if (toastMessage?.messageKey) toastBox.hidden = true;
    hidePreview(); cancelAnimationFrame(ringFrame); focusRing.hidden = true;
    const result = await navigator.jump(item.key, {
      offset: restore?.offset ?? section?.offset, relativeHeight:section?.relativeHeight,
      anchor: section?.resolve ? current => (located = section.resolve(current)) : section && !section.after ? current => {
        const nodes = A.outlineNodes(current.content || current.target);
        const matches = node => C.excerpt(node.textContent,160) === section.text;
        return nodes[section.index] && matches(nodes[section.index]) ? nodes[section.index] : nodes.find(matches);
      } : undefined
    });
    if (!result.ok || destroyed || epoch !== activity || route !== routeAtStart || C.routeFromURL(location.href) !== routeAtStart) return;
    if (restore) {
      const back = returnHistory.at(-1) === restore;
      const from = back ? returnHistory : forwardHistory, to = back ? forwardHistory : returnHistory;
      if (from.at(-1) === restore) {
        from.pop();
        if (origin) { to.push(origin); if (to.length > 20) to.shift(); }
      }
    } else if (origin && (findItem(origin.key) !== result.item ||
        Math.abs(origin.offset - (result.item.target.getBoundingClientRect().top - A.viewportTop(scrollRoot))) > 3)) {
      forwardHistory.length = 0;
      returnHistory.push(origin); if (returnHistory.length > 20) returnHistory.shift();
    }
    returnButton.disabled = !returnHistory.length;
    readingTools.history(fromBack);
    // Only a real, revalidated message in the native chat is a successful jump.
    const selected = railItems.includes(result.item) ? result.item :
      railItems.findLast(m => m.ordinal <= result.item.ordinal) || railItems[0];
    activeKey = selected?.key || '';
    if (selected?.target?.isConnected && (!restore || restore.selected)) {
      selectedLanding = {key:activeKey, root:scrollRoot, top:A.scrollTop(scrollRoot), height:scrollRoot.scrollHeight,
        offset:selected.target.getBoundingClientRect().top - A.viewportTop(scrollRoot)};
    } else if (restore) updateActive();
    paintActive(); scrollListTo(rowMap.has(result.item.key) ? result.item.key : activeKey,false);
    if (restore) toast('已返回刚才的阅读位置');
    else if (section?.after) section.after(result.sectionLocated ? located : null);
    else if (section) toast(result.sectionLocated ? '已定位章节：{title}' : '章节已变化，已定位到所在回复。',{title:C.excerpt(section.text,50)});
    else toast('已定位到{name}',{name:describe(result.item)});

  }
  function returnToReading() {
    const point = returnHistory.at(-1);
    if (point && !findItem(point.key)) {
      returnHistory.pop(); returnButton.disabled = !returnHistory.length; toast('阅读位置尚未加载或已变化。'); return;
    }
    if (point && point.route === route) void jump(point.key,point);
  }
  function forwardReading() {
    const point = forwardHistory.at(-1);
    if (point && !findItem(point.key)) {
      forwardHistory.pop(); readingTools.history(); toast('阅读位置尚未加载或已变化。'); return;
    }
    if (point && point.route === route) void jump(point.key,point);
  }
  function showNearby(index) {
    readingTools.messages();
    activity++; navigator.cancel('nearby'); hidePreview();
    const range = C.nearbyWindow(railItems.length,index,NEARBY_SIZE);
    nearbyKey = railItems[range.start]?.key || '';
    query = ''; search.value = ''; clearSearch.hidden = true; starredOnly = false;
    renderSignature = ''; openPanel(true);
    rowMap.get(railItems[index]?.key)?.go.focus({preventScroll:true});
  }
  function pageNearby(delta) {
    const start = railItems.findIndex(item => item.key === nearbyKey);
    nearbyKey = railItems[C.clamp(start + delta * NEARBY_SIZE,0,Math.max(0,railItems.length - NEARBY_SIZE))]?.key || '';
    renderSignature = ''; render(); list.scrollTop = 0;
  }
  function exportFormat() { return formatPicker.querySelector('input:checked').value; }
  function entriesFor(messages) {
    return messages.map(item => ({
      heading:describe(item),
      body:item.markdown || String(itemText(item)).replace(/([\\`*_[\]<>])/g,'\\$1')
    }));
  }
  function exportMetadata(entries,scopeLabel) {
    return {
      title:t('对话导出'),
      summary:t('范围：{scope}，{count} 条已加载消息。未加载内容不包含。',{scope:scopeLabel,count:entries.length}),
      filename:sitePlatform()+'-messages-'+new Date().toLocaleDateString('sv-SE'),
      language:uiLanguage,count:entries.length
    };
  }
  function asMarkdown(entries,scopeLabel) {
    const {title,summary} = exportMetadata(entries,scopeLabel);
    return '# '+title+'\n\n> '+summary+'\n\n'+entries.map(({heading,body}) =>
      '## '+heading+'\n\n'+body).join('\n\n---\n\n')+'\n';
  }
  async function prepareExport() {
    if (destroyed || !settings.enabled || previewGuard?.check() || checkRoute()) return false;
    const currentRoute = route;
    scanNow(true);
    if (liveThread.length) {
      // A branch switch or a final token in an unmounted row can precede
      // the next scheduled model update, even after a synchronous DOM scan.
      clearTimeout(threadTimer); threadTimer = 0;
      await (threadRequest?.confirmed || readThread(true));
      if (destroyed || !settings.enabled || currentRoute !== C.routeFromURL(location.href)) return false;
      scanNow();
    }
    return route === currentRoute && !previewGuard?.blocked;
  }
  async function deliverExport(entries,scopeLabel,format) {
    if (!entries.length || destroyed || !settings.enabled || previewGuard?.check() || checkRoute()) return;
    const meta = exportMetadata(entries,scopeLabel);
    if (format === 'PDF') {
      await globalThis.GTNextPDF.open({...meta,theme:host.dataset.theme},entries);
      return;
    }
    const url = URL.createObjectURL(new Blob([asMarkdown(entries,scopeLabel)],{type:'text/markdown;charset=utf-8'}));
    exportURLs.add(url);
    const link = el('a'); link.href = url; link.download = meta.filename+'.md';
    shadow.append(link); link.click(); link.remove();
    setTimeout(() => { URL.revokeObjectURL(url); exportURLs.delete(url); },3000);
    toast('已导出 {count} 条已加载消息',{count:entries.length});
  }
  async function exportConversation(listOnly = false) {
    try {
      const format = exportFormat(), filter = [query,starredOnly,resultRole,nearbyKey].join('\n');
      if (!await prepareExport()) return;
      if (listOnly && filter !== [query,starredOnly,resultRole,nearbyKey].join('\n')) {
        toast('内容已变化，请重新选择。'); return;
      }
      const messages = listOnly ? filtered : items;
      const scopeLabel = t(!listOnly ? '提问与回复' : nearbyKey ? '附近消息' : starredOnly ? '收藏列表' : query ? '搜索结果' : '当前显示列表');
      await deliverExport(entriesFor(messages),scopeLabel,format);
    } catch { toast('导出失败，请稍后重试。'); }
  }
  function step(delta) {
    if (!railItems.length) return;
    const index = railItems.findIndex(item => item.key === activeKey);
    jump(railItems[C.clamp(index < 0 ? 0 : index + delta, 0, railItems.length - 1)].key);
  }
  function hidePreview() {
    clearTimeout(previewTimer); cancelAnimationFrame(previewFrame); previewFrame = 0;
    tooltip.classList.remove('visible'); tooltip.hidden = true; tooltip.setAttribute('aria-hidden', 'true'); previewNode = null;
    markers.querySelectorAll('[aria-describedby]').forEach(node => node.removeAttribute('aria-describedby'));
  }
  function deferHidePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(hidePreview, 100); }
  function showPreview(node) {
    if (!settings.enabled || !settings.showPreview || previewGuard?.blocked) return;
    const item = railItems[Number(node.dataset.group)]; if (!item) return;
    clearTimeout(previewTimer); cancelAnimationFrame(previewFrame); previewNode = node;
    const rect = node.getBoundingClientRect(), gap = 8 + 4 + 4, pad = 8;
    const leftAvail = Math.max(0, rect.left - gap - pad), rightAvail = Math.max(0, innerWidth - rect.right - gap - pad);
    const placement = rightAvail > leftAvail ? 'right' : 'left';
    const available = Math.min(288, placement === 'left' ? leftAvail : rightAvail);
    const width = [280, 240, 200, 160].find(w => w <= available) || Math.max(40, Math.min(available, innerWidth - 16));
    const full = (starred(item) ? '★ ' : '') + C.normalizeText(itemText(item));
    // Same single-text, max-three-line tooltip; no metadata header or footer.
    tooltipMeasure.style.width = width + 'px'; tooltipMeasure.textContent = full;
    let shown = full;
    if (tooltipMeasure.offsetHeight > 76) {
      // Measure rendered text rather than guessing the width of Chinese/emoji glyphs.
      const chars = Array.from(full); let lo = 0, hi = chars.length, best = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        tooltipMeasure.textContent = chars.slice(0, mid).join('').trimEnd() + '…';
        if (tooltipMeasure.offsetHeight <= 76) { best = mid; lo = mid + 1; } else hi = mid - 1;
      }
      shown = chars.slice(0, best).join('').trimEnd() + '…';
    }
    tooltipMeasure.textContent = shown;
    const height = Math.min(76, tooltipMeasure.offsetHeight || 40);
    tooltip.classList.remove('visible'); tooltip.textContent = shown; tooltip.hidden = false;
    tooltip.style.width = width + 'px'; tooltip.style.height = height + 'px';
    tooltip.dataset.placement = placement;
    tooltip.style.left = C.clamp(Math.round(placement === 'left' ? rect.left - gap - width : rect.right + gap), pad, Math.max(pad, innerWidth - width - pad)) + 'px';
    tooltip.style.top = C.clamp(Math.round(rect.top + rect.height / 2 - height / 2), pad, Math.max(pad, innerHeight - height - pad)) + 'px';
    tooltip.setAttribute('aria-hidden', 'false'); node.setAttribute('aria-describedby', tooltip.id);
    previewFrame = requestAnimationFrame(() => { previewFrame = 0; if (previewNode === node) tooltip.classList.add('visible'); });
  }
  function filterChanged() {
    activeKey = ''; renderSignature = ''; render(); list.scrollTop = 0; updateActive();
  }
  function cancelPress() { clearTimeout(pressTimer); pressTimer = 0; pressOrigin = null; pressedNode?.classList.remove('holding'); pressedNode = null; }
  readingTools = globalThis.GTNextReadingTools.mount({
    el,on,button,icon,t,host,shadow,panel,search,searchWrap,filterRow,list,footer,readingActions,returnButton,exportActions,
    exportButton,footnote,openPanel,render,scanNow,findItem,jump,describe,itemText,toast,bookmarkKeys,
    dismissToast:() => { clearTimeout(toastTimer); toastBox.hidden = true; toastMessage = null; },
    readingPoint,historySummary,entriesFor,asMarkdown,prepare:prepareExport,deliver:deliverExport,advance:forwardReading,
    onRail:key => railItems.includes(findItem(key)),row:key => rowMap.get(key),reveal:key => scrollListTo(key,false),allRoles:() => changeResultRole('all'),
    retry:() => { historyRead?.retry?.(); scanNow(true); },
    valid:() => !destroyed && settings.enabled && !previewGuard?.check() && !checkRoute(),
    get:() => ({items,filtered,scope,route,query,starredOnly,data,lang:uiLanguage,role:resultRole,panelOpen,
      nearby:nearbyKey,forward:forwardHistory.length,enabled:!destroyed && settings.enabled && !previewGuard?.blocked,
      historyStage:historyRead?.stage,complete:historyRead?.stage === 'complete'})
  });
  previewGuard = globalThis.GTNextPreviewGuard.create({
    host, items: () => items, settings: () => settings, route: () => C.routeFromURL(location.href),
    enabled: () => settings.enabled && !destroyed,
    pause: () => {
      readingTools?.suspend(); activity++; navigator.cancel('preview'); cancelPress(); hidePreview();
      navigationNotice.hidden = true; cancelAnimationFrame(ringFrame); focusRing.hidden = true;
    },
    resume: () => { lastScrollRoot = null; lastScrollPosition = null; renderSignature = ''; scheduleScan(0); }
  });

  on(shadow, 'click', event => {
    if (previewGuard?.check()) { event.preventDefault(); return; }
    let node = event.target.closest?.('button');
    if (widget.contains(event.target) && event.detail > 0) node = markerForEvent(event) || node;
    if (!node) return;
    const action = node.dataset.action;
    if (readingTools.onAction(action,node)) return;
    if (action === 'cancel-jump') { cancelManualNavigation(); return; }
    if (action === 'retry-jump') { void jump(navigationKey, navigationRestore, navigationSection); return; }

    if (action === 'marker' && event.detail > 0 && heldMarker?.key === node.dataset.key && Date.now() < heldMarker.until) {
      heldMarker = null; event.preventDefault(); return;
    }
    switch (action) {
      case 'toggle': openPanel(!panelOpen); break;
      case 'close': openPanel(false); break;
      case 'goto': jump(node.dataset.key); break;
      case 'toggle-outline': if (expandedOutlines.has(node.dataset.key)) expandedOutlines.delete(node.dataset.key); else expandedOutlines.add(node.dataset.key); renderSignature = ''; render(); break;
      case 'heading': {
        const section = findItem(node.dataset.key)?.outline?.[Number(node.dataset.heading)];
        if (section) void jump(node.dataset.key,null,{index:section.index,text:section.text}); break;
      }
      case 'return-reading': returnToReading(); break;
      case 'marker': {
        const index = Number(node.dataset.group);
        if (event.detail > 0 && C.isDense(timelineLayout.y,index)) { showNearby(index); break; }
        if (railItems[index]) jump(railItems[index].key);
        break;
      }
      case 'star': void toggleStar(node.dataset.key); break;
      case 'previous': step(-1); break;
      case 'next': step(1); break;
      case 'first': if (filtered.length) jump(filtered[0].key); break;
      case 'last': if (filtered.length) jump(filtered.at(-1).key); break;
      case 'rescan-empty': search.focus({preventScroll:true}); // Fall through to the same scan as the header.
      case 'rescan': historyRead?.retry?.(); scanNow(true); toast('已识别 {count} 条已加载消息',{count:items.length}); break;
      case 'export-markdown': void exportConversation(); break;
      case 'export-list': void exportConversation(true); break;
      case 'nearby-previous': pageNearby(-1); break;
      case 'nearby-next': pageNearby(1); break;
      case 'nearby-exit': nearbyKey = ''; filterChanged(); break;
      case 'reset-filters':
        nearbyKey = ''; starredOnly = false; searchRole = starRole = 'all';
        // Fall through to clear the text field without changing the saved timeline scope.
      case 'clear-search': search.value = ''; query = ''; clearSearch.hidden = true; filterChanged(); search.focus({preventScroll:true}); break;
      case 'filter-stars': nearbyKey = ''; starredOnly = !starredOnly; filterChanged(); break;
      case 'info': diagnosticsBox.hidden = !diagnosticsBox.hidden; infoButton.setAttribute('aria-expanded', String(!diagnosticsBox.hidden)); break;
    }
  });
  on(search, 'input', () => { nearbyKey = ''; query = search.value; clearSearch.hidden = !query; filterChanged(); });
  on(formatPicker, 'change', render);
  function changeResultRole(value) {
    if (starredOnly) starRole = value; else searchRole = value;
    filterChanged();
  }
  on(scopeSelect,'change',() => {
    nearbyKey = '';
    if (query.trim() || starredOnly) changeResultRole(scopeSelect.value);
    else void saveSetting('includeAssistant',scopeSelect.value === 'all');
  });
  on(list, 'wheel', () => { pausedFollowUntil = Date.now() + 4000; }, {passive: true});
  on(list, 'pointerdown', () => { pausedFollowUntil = Date.now() + 4000; }, {passive: true});
  on(markers, 'pointerover', event => { const node = event.target.closest?.('.marker'); if (node) showPreview(node); });
  on(markers, 'pointerleave', deferHidePreview);
  on(markers, 'focusin', event => { const node = event.target.closest?.('.marker'); if (node) showPreview(node); });
  on(markers, 'focusout', deferHidePreview);
  on(markers, 'contextmenu', event => {
    if (previewGuard?.check()) return;
    const node = markerForEvent(event);
    if (!node) return;
    event.preventDefault(); cancelPress();
    if (heldMarker?.key === node.dataset.key && Date.now() < heldMarker.until) return;
    void toggleStar(node.dataset.key, true);
  });
  on(markers, 'pointerdown', event => {
    if (previewGuard?.check()) return;
    heldMarker = null;
    if (event.button !== 0) return;
    const node = markerForEvent(event);
    if (!node) return;
    cancelPress(); const epoch = renderEpoch; pressOrigin = {x: event.clientX, y: event.clientY};
    pressedNode = node; node.classList.add('holding');
    pressTimer = setTimeout(() => {
      if (epoch !== renderEpoch) { cancelPress(); return; }
      heldMarker = {key:node.dataset.key, until:Infinity};
      cancelPress(); void toggleStar(node.dataset.key, true);
    }, 550);
  });
  function endPress() {
    if (heldMarker?.until === Infinity) heldMarker.until = Date.now() + 800;
    cancelPress();
  }
  on(window, 'pointerup', endPress, true); on(window, 'pointercancel', endPress, true);
  on(window, 'blur', () => { cancelNavigation('blur'); cancelPress(); hidePreview(); });
  on(window, 'pointermove', event => {
    if (pressOrigin && Math.hypot(event.clientX - pressOrigin.x, event.clientY - pressOrigin.y) > 6) cancelPress();
  }, {passive: true});
  on(markers, 'pointermove', event => {
    const node = markerForEvent(event); if (node && node !== previewNode) showPreview(node);
  }, {passive: true});
  on(widget, 'wheel', event => {
    if (!scrollRoot || previewGuard?.check()) return;
    event.preventDefault(); cancelManualNavigation(); cancelPress(); hidePreview();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? (A.isDocumentScroller(scrollRoot) ? innerHeight : scrollRoot.clientHeight) : 1;
    const destination = A.scrollTop(scrollRoot) + event.deltaY * unit;
    if (A.isDocumentScroller(scrollRoot)) window.scrollTo({top: destination, behavior: 'instant'});
    else scrollRoot.scrollTo({top: destination, behavior: 'instant'});
    requestPositionUpdate();
  }, {passive: false});
  on(shadow, 'keydown', event => {
    if (previewGuard?.check()) return;
    // Do not let ChatGPT consume keystrokes typed in the directory's search input.
    event.stopPropagation();
    if (readingTools.keyboard(event)) return;
    if (event.target.closest?.('.marker') && !event.altKey && !event.ctrlKey && !event.metaKey && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); const index = Number(event.target.dataset.group);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? markerNodes.length - 1 : C.clamp(index + (event.key === 'ArrowUp' ? -1 : 1), 0, markerNodes.length - 1);
      markerNodes[next]?.focus({preventScroll: true}); return;
    }
    const shortcut = C.shortcutAction(settings,event);
    if (shortcut === 'toggle') { event.preventDefault(); openPanel(!panelOpen); }
    else if (shortcut === 'search') { event.preventDefault(); openPanel(true, true); }
    else if (settings.keyboard && !event.isComposing && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && ['ArrowUp', 'ArrowDown'].includes(event.code) && !event.target.closest?.('input, textarea, select')) { event.preventDefault(); step(event.code === 'ArrowUp' ? -1 : 1); }
    else if (event.isComposing || event.keyCode === 229) return;
    else if (event.key === 'Escape') { event.preventDefault(); if (navigator.busy || !navigationNotice.hidden) { cancelManualNavigation(); } else if (!readingTools.escape()) openPanel(false); }
    else if (event.key === 'Enter' && event.target === search && filtered.length) { event.preventDefault(); if (!readingTools.goOccurrence(event.shiftKey ? -1 : 1)) jump(filtered[0].key); }
    else if (['ArrowDown','ArrowUp'].includes(event.key) && event.target === search && filtered.length && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      event.preventDefault();
      const item = event.key === 'ArrowDown' ? filtered[0] : filtered.at(-1);
      rowMap.get(item.key)?.go.focus({preventScroll:true}); scrollListTo(item.key,false);
    }
    else if (event.target.matches?.('.message-link') && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const index = filtered.findIndex(item => item.key === event.target.dataset.key);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? filtered.length - 1 : C.clamp(index + (event.key === 'ArrowUp' ? -1 : 1), 0, filtered.length - 1);
      rowMap.get(filtered[next]?.key)?.go.focus({preventScroll:true}); scrollListTo(filtered[next]?.key,false);
    }
    else if (event.target.matches?.('.heading-link') && ['ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault(); const links = rowMap.get(event.target.dataset.key)?.headingLinks || [];
      const index = links.indexOf(event.target);
      const next = links[C.clamp(index + (event.key === 'ArrowUp' ? -1 : 1), 0, links.length - 1)];
      next?.focus({preventScroll:true}); revealInList(next);
    }
  });
  on(document, 'keydown', event => {
    if (previewGuard?.check() || !settings.enabled || !settings.keyboard || event.isComposing || event.repeat || event.defaultPrevented || event.composedPath().includes(host)) return;
    const shortcut = C.shortcutAction(settings,event);
    if (shortcut === 'toggle') { event.preventDefault(); event.stopPropagation(); openPanel(!panelOpen, !panelOpen); return; }
    if (shortcut === 'search') { event.preventDefault(); event.stopPropagation(); openPanel(true, true); return; }
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
    const target = event.composedPath()[0];
    if (target?.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); step(event.code === 'ArrowUp' ? -1 : 1); }
  }, true);
  on(window, 'scroll', event => { if (!previewGuard?.blocked && !event.composedPath().includes(host)) { observeScrollDirection(); hidePreview(); requestPositionUpdate(); scheduleScan(160); } }, {capture: true, passive: true});
  on(window, 'resize', () => { renderSignature = ''; scheduleScan(100); hidePreview(); });
  on(window, 'popstate', () => { checkRoute(); scheduleScan(80); });
  on(window, 'online', () => { historyRead?.retry?.(); scheduleScan(0); });
  on(window, 'message', receiveThread);
  on(document, 'visibilitychange', () => { if (document.hidden) cancelNavigation('hidden'); if (!document.hidden) { checkRoute(); scheduleScan(80); } });
  on(document, 'load', event => { if (event.target instanceof HTMLImageElement) { A.invalidateTextCache([event]); scheduleScan(100); } }, true);
  on(darkPreference, 'change', updateTheme);
  on(window, 'languagechange', () => {
    if (settings.language !== 'auto') return;
    applyLanguage(); render(); updateGeometry(); updateActive();
  });

  const observer = new MutationObserver(records => {
    if (!settings.enabled || destroyed) return;
    const changes = records.filter(record => record.target !== host && !host.contains(record.target));
    if (changes.length) { readingTools.invalidateDOM(); A.invalidateTextCache(changes); checkRoute(); scheduleScan(); }
  });
  observer.observe(document.documentElement, {subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['data-message-author-role', 'data-message-role', 'data-message-id', 'data-turn-key', 'data-turn', 'data-content-search-unit-key', 'data-chatgpt-search-unit-key', 'data-chatgpt-selection-message-id', 'data-chatgpt-search-message-ids', 'data-user-message-bubble', 'data-user-message-copy', 'data-assistant-markdown-root', 'data-response-body', 'data-response-id', 'data-testid', 'id', 'class', 'style', 'role', 'hidden', 'aria-hidden', 'inert', 'src', 'srcset', 'href', 'alt', 'title', 'aria-label', 'data-math', 'data-formula', 'data-url', 'data-chatgpt-copy-code', 'data-code-block', 'data-language']});
  const themeObserver = new MutationObserver(updateTheme);
  themeObserver.observe(document.documentElement, {attributes: true, attributeFilter: ['class', 'data-theme', 'data-color-mode', 'style']});
  if (document.body) themeObserver.observe(document.body, {attributes: true, attributeFilter: ['class', 'data-theme', 'data-color-mode', 'style']});
  const resizeObserver = new ResizeObserver(() => { scheduleScan(160); });
  if (document.body) resizeObserver.observe(document.body);

  function storageChanged(changes, area) {
    if (area !== 'local' || destroyed) return;
    let changedSettings = false, changedStars = false;
    for (const [key, change] of Object.entries(changes)) {
      if (change.newValue === undefined) delete data[key]; else data[key] = globalThis.GTNextWorkspaceCore.marker(key,change.newValue);
      if (key.startsWith(C.SETTING_PREFIX)) changedSettings = true;
      if (key.startsWith(C.STAR_PREFIX)) changedStars = true;
    }
    const changedReading = readingTools.changed(changes);
    if (changedStars) starRevision++;
    if (updateNotice && (changes[GTNextUpdates.AVAILABLE] || changes[GTNextUpdates.LATER])) {
      updateNotice.sync(data,settings.enabled,!!changes[GTNextUpdates.AVAILABLE]);
    }
    if (changedSettings) {
      settings = C.settingsForSite(data,sitePlatform());
      if (!settings.enabled) {
        selectedLanding = null; heldMarker = null; cancelPress();
        clearTimeout(toastTimer); toastBox.hidden = true; toastMessage = null;
      }
      applyLanguage();
      renderSignature = ''; updateTheme(); updateVisibility();
      if (!settings.enabled) { refreshPosition?.cancel('disabled'); activity++; navigator.reset(); previewGuard?.reset(); navigationNotice.hidden = true; readingTools.reset(); forwardHistory.length = 0; returnHistory.length = 0; expandedOutlines.clear(); nearbyKey = ''; returnButton.disabled = true; loadedIndex.reset(); resetThread(); items = []; railItems = []; filtered = []; diagnostics = {...diagnostics, users: 0, assistants: 0}; cancelAnimationFrame(ringFrame); focusRing.hidden = true; render(); }
      else scanNow();
    } else if (changedStars || changedReading) { render(); updateGeometry(); updateActive(); }
  }
  // The outline is also a reading surface. Capture here before website or
  // shadow handlers consume input; a fresh jump shortcut runs later.
  for (const name of ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown']) on(window, name, event => {
    if (name === 'keydown' && !['Escape', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return;
    if (event.key === 'Escape' && event.composedPath().includes(host)) return;
    // The button needs to survive until click. Its own handler takes over.
    if (name === 'pointerdown' && event.composedPath().some(node => node === navigationCancel || node === navigationRetry)) return;
    cancelManualNavigation();
  }, {capture: true, passive: true});
  chrome.storage.onChanged.addListener(storageChanged);
  function getStatus() {
    return {ok: true, version: C.VERSION, language:uiLanguage, platform:sitePlatform(), platformName:siteName(), enabled: settings.enabled, loaded: items.length, users: diagnostics.users || 0,
      assistants: diagnostics.assistants || 0, visible: railItems.length, matched: filtered.length, adapter: diagnostics.adapter, theme: host.dataset.theme,
      persistentBookmarks: scope.persistent, storageError,
      history: {stage: historyRead?.stage || (thread.length ? 'indexed' : 'observing'), complete: historyRead?.stage === 'complete', indexed: items.length,
        mounted: items.filter(m => m.target?.isConnected).length, summary: historySummary(), mode: thread.length ? 'active-branch' : 'loaded-only'},
      navigation: navigator.status(),
      refresh: refreshPosition?.status() || {stage:'inactive', reason:location.hash ? 'url-anchor' : 'not-reload', attempts:0},
      preview: previewGuard?.status(),
      diagnostics: {...diagnostics, scanCount, lastScanMs},
      limits: [historyNote(),
        '点击已加载节点时按需自动翻页定位；失败提示重试，不弹缓存正文', '搜索索引有长度限制，导出保留已读取的完整正文。'].map(key=>t(key)),
      // Deliberately no URL, conversation IDs, message IDs, search query or message text.
      panelOpen};
  }
  function libraryRequest(message) {
    const W = globalThis.GTNextWorkspaceCore, key = message.key, go = message.type === 'GTN_GO_STAR';
    if (!scope.persistent || !W.belongs(key,location.href) || checkRoute()) return {state:'different'};
    if (!settings.enabled) return {state:'disabled'};
    if (go && (readerTookControl || document.hidden || previewGuard?.check() || !W.address(key,location.href))) return {state:'cancelled'};
    if (!go) scanNow(true);
    // Inspect only the active conversation. Avoid persisting or displaying any
    // other bookmark metadata in the host page.
    const found = items.find(m => bookmarkKeys(m).some(k => C.starKey(scope,k) === key));
    if (go) {
      if (data[key]?.details?.canReturn && found) {
        void jump(found.key); return {state:'located'};
      }
      if (message.final) { toast('收藏可能尚未加载或不在当前分支。'); return {state:'missing'}; }
      return {state:'loading'};
    }
    if (!found || globalThis.GTNextReadingCore.stamp(found) !== message.stamp) return {state:'changed'};
    const reply = {state:'ready',address:W.address(key,location.href)};
    if (message.excerpt === true && !found.placeholder?.pending) {
      const text = (found.markdown || found.text || '').replace(/\(<?data:image\/[^)\n]+>?\)/gi,'(…)');
      reply.excerpt = W.excerpt(text); reply.shortened = text.length > reply.excerpt.length || !!found.truncated;
    }
    return reply;
  }
  function messageListener(message, sender, respond) {
    if (sender.id !== chrome.runtime.id || destroyed || !message?.type?.startsWith('GTN_')) return;
    if (message.type === 'GTN_LIBRARY_SOURCE' || message.type === 'GTN_GO_STAR') {
      if (!sender.url || sender.url.split('#')[0] !== chrome.runtime.getURL('popup/library.html')) return;
      respond(libraryRequest(message)); return;
    }
    if (message.type === 'GTN_STATUS') { respond(getStatus()); return; }
    if (message.type === 'GTN_RESET_INDEX') { selectedLanding = null; navigator.reset(); navigationNotice.hidden = true; readingTools.reset(); forwardHistory.length = 0; returnHistory.length = 0; expandedOutlines.clear(); nearbyKey = ''; returnButton.disabled = true; loadedIndex.reset(); resetThread(); items = []; renderSignature = ''; scanNow(); respond(getStatus()); return; }
    if (message.type === 'GTN_RESCAN') { historyRead?.retry?.(); scanNow(true); respond(getStatus()); return; }
    if (message.type === 'GTN_OPEN') { openPanel(true, true); respond({ok: true}); return; }
    if (message.type === 'GTN_STEP') { step(message.delta === -1 ? -1 : 1); respond({ok: true}); }
  }
  chrome.runtime.onMessage.addListener(messageListener);
  function destroy() {
    refreshPosition?.cancel('destroyed');
    updateNotice?.destroy(); readingTools.reset();
    destroyed = true; activity++; previewGuard?.destroy(); navigator.destroy(); loadedIndex.reset(); resetThread(); observer.disconnect(); themeObserver.disconnect(); resizeObserver.disconnect();
    clearInterval(routeTimer); clearTimeout(scanTimer); clearTimeout(toastTimer); cancelPress(); hidePreview();
    cancelAnimationFrame(frame); cancelAnimationFrame(ringFrame); listeners.forEach(remove => remove());
    try { chrome.storage.onChanged.removeListener(storageChanged); chrome.runtime.onMessage.removeListener(messageListener); } catch { /* Context invalidated. */ }
    host.remove(); items = []; railItems = []; filtered = []; returnHistory.length = 0; rowMap.clear(); itemByKey.clear(); data = {};
    expandedOutlines.clear(); exportURLs.forEach(url => URL.revokeObjectURL(url)); exportURLs.clear();
  }
  globalThis.__GTNextInstance = {destroy};
  // Idle route lifecycle and DOM rescans do not move the conversation.
  routeTimer = setInterval(() => {
    if (document.hidden || destroyed) return;
    try { if (!chrome.runtime.id) { destroy(); return; } } catch { destroy(); return; }
    checkRoute();
    if (Date.now() - lastSafetyScan > 7000) scheduleScan(100);
  }, 700);
  (async () => {
    try {
      data = await chrome.storage.local.get(null);
      for (const key of Object.keys(data)) data[key] = globalThis.GTNextWorkspaceCore.marker(key,data[key]);
      settings = C.settingsForSite(data,sitePlatform());
    }
    catch { storageError = true; toast('无法读取扩展设置。扩展更新后，请刷新页面。'); }
    if (destroyed) return;
    applyLanguage(); updateTheme(); updateVisibility(); readingTools.cleanup(); if (settings.enabled) scanNow(); else render();
    if (refreshPosition) {
      if (!sameRefreshConversation(location.href)) refreshPosition.cancel('no-conversation');
      else if (!settings.enabled || storageError) refreshPosition.cancel(storageError ? 'settings-unavailable' : 'disabled');
      refreshPosition.start({
        getLatestTarget: () => items.findLast(item => item.target?.isConnected)?.target,
        isCurrent: () => settings.enabled && !destroyed && sameRefreshConversation(location.href),
        isPaused: () => !!previewGuard?.blocked,
        isLatestMounted: () => {
          const latest = thread.findLast(item => item.role === 'user');
          return latest ? !!findItem(latest.key)?.target?.isConnected : null;
        },
        onStatus: ({stage, reason, attempts}) => {
          host.dataset.refreshStage = stage;
          host.dataset.refreshReason = reason;
          host.dataset.refreshAttempts = String(attempts);
          if (stage === 'done') requestPositionUpdate();
        }
      });
    }
  })();
})();
