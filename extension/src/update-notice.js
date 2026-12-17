/* Shared by the outline, toolbar popup and settings tab. */
(function (root) {
  'use strict';
  const U = root.GTNextUpdates;
  const message = '有新版本可用，建议更新以获得更好的使用体验。';
  function mount({before, t, launcher, focusAfter}) {
    const info = U.installation(chrome.runtime);
    if (!info) return null;
    // Edge can also install the Chrome Web Store edition. The browser determines
    // the instructions only. The signed extension ID determines the store.
    const edge = /\bEdg(?:A|iOS)?\//.test(navigator.userAgent) ||
      navigator.userAgentData?.brands?.some(b => b.brand === 'Microsoft Edge');
    const manager = edge ? 'edge://extensions/' : 'chrome://extensions/';
    const make = (tag, className) => {
      const node = document.createElement(tag);
      node.className = className;
      if (tag === 'button') node.type = 'button';
      return node;
    };
    const card = make('section','update-card'), heading = make('div','update-heading');
    const icon = make('span','update-bell'), text = make('span','update-message');
    icon.textContent = '🔔'; icon.setAttribute('aria-hidden','true');
    text.id = 'gtn-update-message'; text.setAttribute('role','status');
    card.setAttribute('aria-labelledby',text.id);
    const actions = make('div','update-actions'), how = make('button','update-how'), later = make('button','update-later');
    const guide = make('div','update-guide'), versions = make('strong','update-versions');
    const steps = make('p','update-steps'), manual = make('p','update-manual');
    const error = make('p','update-error'); error.setAttribute('role','alert');
    guide.id = 'gtn-update-guide'; how.setAttribute('aria-controls',guide.id);
    card.hidden = guide.hidden = error.hidden = true;
    heading.append(icon,text); actions.append(how,later); guide.append(versions,steps,manual);
    card.append(heading,actions,guide,error); before.before(card);
    let offer, reminder, timer, request = 0, active = false, disposed = false, resumeCheck = false;
    function translate() {
      const label = t(message);
      if (text.textContent !== label) text.textContent = label;
      how.textContent = t(guide.hidden ? '查看更新方法' : '收起更新方法');
      how.setAttribute('aria-expanded', String(!guide.hidden));
      later.textContent = t('稍后提醒');
      later.setAttribute('aria-label',later.textContent);
      later.title = t('24 小时后再提醒此版本');
      steps.textContent = t('先保存工作并关闭扩展设置和 PDF 预览，重启浏览器后刷新对话页。');
      manual.textContent = t('手动检查时，在地址栏打开 {page}，开启开发者模式并点击“更新”。',{page:manager});
      error.textContent = t('未能保存提醒时间，请重试。');
    }
    function render() {
      clearTimeout(timer);
      const now = Date.now(), show = active && U.visible(info,offer,reminder,now);
      card.hidden = !show;
      launcher?.toggleAttribute('data-update',show);
      if (launcher) {
        if (show) launcher.setAttribute('aria-describedby',text.id);
        else launcher.removeAttribute('aria-describedby');
      }
      if (show) {
        resumeCheck = false;
        versions.textContent = info.store + ' · v' + info.installed + ' → v' + offer.version;
        translate();
        timer = setTimeout(render, offer.checkedAt + U.DAY - now + 1);
        return;
      }
      guide.hidden = true; error.hidden = true;
      if (active && U.pendingReminder(info,reminder,now)) {
        resumeCheck = false;
        // This one-shot wakeup is requested by the reader. Reconfirm eligibility
        // instead of resurrecting a day-old offer or polling in the background.
        timer = setTimeout(() => {
          if (document.hidden) resumeCheck = true;
          else void refresh(true);
        },reminder.until - now + 1);
      }
    }
    function onVisibility() {
      if (document.hidden || !active || disposed) return;
      if (resumeCheck) { resumeCheck = false; void refresh(true); }
      else if (!card.hidden) render();
    }
    document.addEventListener('visibilitychange',onVisibility);
    async function refresh(open = false) {
      if (!active || disposed) return;
      const stamp = ++request;
      let next;
      try { next = await chrome.runtime.sendMessage({type:'GTN_UPDATE_STATUS',open}); }
      catch { /* No native confirmation means no reminder. */ }
      if (disposed || stamp !== request) return;
      if (offer?.version !== next?.version) { guide.hidden = true; error.hidden = true; }
      offer = next; render();
    }
    function sync(data, enabled, changed = false) {
      if (disposed) return;
      const start = enabled && !active;
      active = enabled; reminder = data[U.LATER];
      if (!active) { request++; offer = null; resumeCheck = false; }
      render();
      // The disk record is just a hint. Ask the worker for its session-only
      // confirmation, including when an already open page sees a native event.
      if (active && (changed || (start && U.isNewer(info,data[U.AVAILABLE])))) void refresh();
    }
    how.addEventListener('click', () => {
      guide.hidden = !guide.hidden;
      translate();
    });
    later.addEventListener('click', async () => {
      if (card.hidden || !offer || later.disabled) return;
      const target = {id:info.id, installed:info.installed, version:offer.version, until:Date.now()+U.DAY};
      const focused = card.contains(card.getRootNode().activeElement);
      later.disabled = true; error.hidden = true;
      try {
        await chrome.storage.local.set({[U.LATER]:target});
        if (disposed) return;
        reminder = target; render();
        if (focused && card.hidden) focusAfter?.()?.focus({preventScroll:true});
      } catch { if (!disposed) error.hidden = false; }
      finally { later.disabled = false; }
    });
    return {sync,refresh,destroy() {
      disposed = true; active = false; request++; clearTimeout(timer);
      document.removeEventListener('visibilitychange',onVisibility);
      launcher?.removeAttribute('data-update'); launcher?.removeAttribute('aria-describedby');
      card.remove();
    }};
  }
  root.GTNextUpdateNotice = Object.freeze({mount});
})(globalThis);
