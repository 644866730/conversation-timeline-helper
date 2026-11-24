/* Keep the actual reading viewport across a native image/file dialog.
 * No history loading, no virtualizer seek, no focus override and no prototype patches.
 * Checkpoints exist only in this tab; a route change or fresh user input discards them.
 */
(function (global) {
  'use strict';
  const A = global.GTNextAdapter;
  const MODALS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open], ' +
    '[data-testid="image-lightbox"], [data-testid="image-viewer"], [data-testid="file-preview-modal"]';
  const VIEWERS = '[data-testid="image-lightbox"], [data-testid="image-viewer"], [data-testid="file-preview-modal"], ' +
    '[data-test-id="image-lightbox"], [data-test-id="image-viewer"], [data-test-id="file-preview-modal"]';
  const TURN = A.MESSAGE_SELECTOR;
  function create(hooks) {
    let phase = 'idle', checkpoint = null, candidate = null, lastGood = null;
    let timer = 0, frame = 0, destroyed = false, endAt = 0, restoreAfter = 0, correcting = false;
    let route = hooks.route(), corrections = 0, outcome = 'none', sawModal = false;
    const listeners = [];
    const on = (target, type, fn, options) => {
      target.addEventListener(type, fn, options);
      listeners.push(() => target.removeEventListener(type, fn, options));
    };
    const ours = node => node === hooks.host || hooks.host.contains(node);
    function visible(node) {
      if (!node?.isConnected || ours(node) || node.closest('[hidden], [aria-hidden="true"]')) return false;
      const style = getComputedStyle(node), r = node.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0' &&
        r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
    }
    function mediaViewer(node) {
      if (node.matches(VIEWERS) || node.querySelector(VIEWERS)) return true;
      // A large rendered image/video/document in a full-page modal is evidence
      // of a viewer. Small avatars/icons in settings/share dialogs are not.
      const bounds = node.getBoundingClientRect();
      if (bounds.width * bounds.height < innerWidth * innerHeight * .55) return false;
      return [...node.querySelectorAll('img,video,canvas,iframe,embed,object')].some(media => {
        const rect = media.getBoundingClientRect();
        return visible(media) && rect.width >= 160 && rect.height >= 100;
      });
    }
    function overlayState() {
      let blocked = false, media = false;
      const fullscreen = document.fullscreenElement;
      if (fullscreen && !ours(fullscreen)) {
        blocked = true;
        media = fullscreen.matches('img,video,canvas,iframe,embed,object') || mediaViewer(fullscreen);
      }
      // Native scroll-lock/inert often arrives a frame before the dialog portal.
      // Ordinary overflow:hidden is NOT a signal: ChatGPT uses it for its app shell.
      const lock = document.body?.getAttribute('data-scroll-locked');
      const locked = lock !== null && lock !== undefined && lock !== '0' && lock !== 'false';
      const mains = [...new Set([...document.querySelectorAll('main, [role="main"], #thread'), A.conversationScope()].filter(Boolean))];
      const targets = hooks.items().map(item => item.target).filter(node => node?.isConnected);
      // An inactive/hidden second main (e.g. a canvas or old route) must not
      // disable the timeline belonging to the still-readable conversation.
      const active = targets.length ? mains.filter(main => targets.some(node => main.contains(node))) : mains;
      const inert = active.some(main => main.isConnected && main.querySelector(TURN) &&
        !!main.closest('[inert], [aria-hidden="true"]') && main.getBoundingClientRect().width > 0);
      for (const node of document.querySelectorAll(MODALS + ', ' + VIEWERS)) {
        if (!visible(node)) continue;
        const viewer = mediaViewer(node);
        // role=dialog alone does not make a non-modal popover a preview.
        const modal = viewer || node.getAttribute('aria-modal') === 'true' || node.matches('dialog:modal') ||
          (node.getAttribute('aria-modal') !== 'false' && (locked || inert));
        if (modal) { blocked = true; media ||= viewer; }
      }
      return {blocked: blocked || locked || inert, modal: blocked, media};
    }
    const overlayOpen = () => overlayState().blocked;
    function capture() {
      if (!hooks.enabled() || document.hidden) return null;
      const live = hooks.items().filter(item => item.target?.isConnected);
      if (!live.length) return null;
      const root = A.findConversationScroller(), top = A.scrollTop(root), edge = A.viewportTop(root);
      const height = A.isDocumentScroller(root) ? innerHeight : root.clientHeight;
      if (!Number.isFinite(top) || height <= 0) return null;
      const anchors = [];
      for (const item of live) {
        const r = item.target.getBoundingClientRect();
        if (r.width > 0 && r.bottom > edge + 32 && r.top < edge + height && A.findScrollParent(item.target) === root) {
          anchors.push({key: item.key, offset: r.top - edge});
          if (anchors.length === 3) break;
        }
      }
      return {route: hooks.route(), root, top, scrollHeight: root.scrollHeight, anchors, at: performance.now()};
    }
    function remember() {
      if (!destroyed && phase === 'idle' && hooks.enabled() && !overlayOpen()) lastGood = capture();
    }
    function conceal(value) {
      // Never modify the page's dialog, focus trap, overflow or other app nodes.
      hooks.host.toggleAttribute('data-preview-blocked', value);
      hooks.host.inert = value;
      if (value) hooks.host.setAttribute('aria-hidden', 'true'); else hooks.host.removeAttribute('aria-hidden');
    }
    function clearWork() { clearTimeout(timer); timer = 0; cancelAnimationFrame(frame); frame = 0; }
    function finish(reason) {
      clearWork(); const wasBlocked = phase !== 'idle';
      phase = 'idle'; checkpoint = candidate = lastGood = null; outcome = reason;
      conceal(false);
      if (wasBlocked && !destroyed) hooks.resume?.();
    }
    function reset() { finish('reset'); route = hooks.route(); corrections = 0; }
    function restore() {
      if (!checkpoint || checkpoint.route !== hooks.route() || document.hidden || !hooks.enabled() || performance.now() < restoreAfter) return;
      // Resolve actual current message IDs, not cached ordinals or active timeline dots.
      const live = A.collect(hooks.settings()).items;
      let root = null, desired = null;
      for (const anchor of checkpoint.anchors) {
        const item = live.find(m => m.key === anchor.key || m.aliases?.includes(anchor.key));
        if (!item?.target?.isConnected) continue;
        root = A.findScrollParent(item.target);
        desired = A.scrollTop(root) + item.target.getBoundingClientRect().top - A.viewportTop(root) - anchor.offset;
        break;
      }
      if (!root) {
        // A temporarily virtualized anchor can be recovered only in the SAME
        // coordinate frame. Never guess an old message from a different page.
        root = checkpoint.root;
        if (!root?.isConnected || Math.abs(root.scrollHeight - checkpoint.scrollHeight) > 4) return;
        desired = checkpoint.top;
      }
      const bounds = A.scrollBounds(root);
      if (!Number.isFinite(desired) || desired < bounds.min - 2 || desired > bounds.max + 2) return;
      const top = Math.min(bounds.max, Math.max(bounds.min, desired));
      if (Math.abs(A.scrollTop(root) - top) <= 2) return;
      correcting = true;
      try {
        // Do not animate a correction or trigger navigation/pagination buttons.
        if (A.isDocumentScroller(root)) window.scrollTo({top, behavior: 'instant'});
        else root.scrollTo({top, behavior: 'instant'});
        corrections++;
      } finally { correcting = false; }
      // Restore once, then relinquish the viewport. A one-second pursuit of
      // this checkpoint can misclassify later app/native reading as drift.
      finish('restored');
    }
    function tick() {
      timer = 0;
      if (destroyed) return;
      check();
      if (phase === 'settling') {
        restore();
        if (performance.now() >= endAt) { finish(corrections ? 'restored' : 'unchanged'); return; }
      }
      if (phase !== 'idle' && !timer) timer = setTimeout(tick, phase === 'open' ? 140 : 80);
    }
    function check() {
      if (destroyed) return false;
      if (hooks.route() !== route) reset();
      if (!hooks.enabled()) { if (phase !== 'idle') finish('disabled'); return false; }
      const overlay = overlayState();
      if (overlay.blocked) {
        if (phase === 'idle') {
          corrections = 0; outcome = 'none'; sawModal = false;
          cancelAnimationFrame(frame); frame = 0;
          phase = 'open'; conceal(true); hooks.pause?.();
        } else phase = 'open'; // Nested viewers share the original checkpoint.
        if (overlay.modal && !sawModal) {
          sawModal = true;
          // A lock can arrive before the viewer mounts. Only the first actual
          // modal can authorize recovery, and a user gesture takes precedence.
          if (overlay.media && outcome === 'none') {
            const fresh = candidate && performance.now() - candidate.at < 1800 ? candidate : null;
            const previous = lastGood && performance.now() - lastGood.at < 1200 ? lastGood : null;
            checkpoint = fresh || previous || capture();
            if (checkpoint?.route !== hooks.route()) checkpoint = null;
          }
        }
        if (!timer) timer = setTimeout(tick, 140);
      } else if (phase === 'open') {
        if (!checkpoint) { finish(outcome === 'none' ? 'not-preview' : outcome); return false; }
        phase = 'settling'; endAt = performance.now() + 1000;
        // Let close-handler timers, native focus and scroll-lock teardown finish
        // before the single correction. Never correct on the same close frame.
        restoreAfter = performance.now() + 100;
        clearTimeout(timer); timer = 0;
        // Wait until the current close/focus/scroll-lock cleanup has completed.
        frame = requestAnimationFrame(() => { frame = 0; tick(); });
      }
      return phase !== 'idle';
    }
    function interaction(event) {
      if (destroyed || !hooks.enabled()) return;
      const moving = event.type === 'pointermove';
      if (moving && (!event.buttons || phase === 'idle')) return;
      const scrolling = ['wheel','touchstart','touchmove'].includes(event.type);
      // Ordinary browsing never has a restore to cancel. Keep it off the
      // modal discovery path so hand-scrolling a long chat stays lightweight.
      if (scrolling && phase === 'idle') { candidate = null; return; }
      // Closing pointerdown/keydown runs while the dialog is still open. A NEW
      // gesture after closing abandons restoration, rather than fighting the user.
      // The website may leave an inert flag or scroll lock behind after the
      // actual overlay closes. Keep the controls paused but discard recovery.
      if (phase !== 'idle') {
        const overlay = overlayState();
        if (!overlay.modal) {
          if (overlay.blocked) { checkpoint = null; outcome = 'user'; }
          else finish('user');
        }
        return;
      }
      if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
      const target = event.composedPath()[0];
      if (!(target instanceof Element) || event.composedPath().includes(hooks.host) || !target.closest(TURN)) return;
      // Pointerdown precedes default focus scrolling. Do not overwrite it on click.
      if (event.type === 'click' && candidate && performance.now() - candidate.at < 1200) return;
      const opener = target.closest('button,[role="button"],a');
      const label = opener ? (opener.getAttribute('aria-label') || '') + ' ' + (opener.textContent || '') : '';
      const media = target.closest('img,video,canvas,' + VIEWERS) ||
        opener?.matches('a[download]') || /(?:preview|预览|預覽|打开附件|開啟附件|view file|open file)/i.test(label);
      candidate = media && !overlayOpen() ? capture() : null;
    }
    // Window capture runs before page-level handlers can stop propagation or
    // initiate native scrolling, including scrollbar/trackpad input.
    for (const name of ['pointerdown','pointermove','touchstart','touchmove','wheel','keydown','click']) on(window, name, interaction, {capture: true, passive: true});
    on(window, 'scroll', () => {
      if (correcting) return;
      if (phase === 'settling') {
        // Native focus restoration may be delayed until after close animations.
        // Correct the resulting drift on the next frame, not the next poll tick.
        if (!frame) frame = requestAnimationFrame(() => {
          frame = 0; check(); if (phase === 'settling') restore();
        });
        return;
      }
      if (phase !== 'idle') return;
      candidate = null;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; remember(); });
    }, {capture: true, passive: true});
    for (const name of ['fullscreenchange','close','cancel','toggle']) on(document, name, () => check(), true);
    on(document, 'visibilitychange', () => { if (document.hidden && phase !== 'idle') { checkpoint = null; outcome = 'hidden'; } else check(); });
    const observer = new MutationObserver(records => {
      if (records.some(record => !ours(record.target))) check();
    });
    observer.observe(document.documentElement, {childList: true, subtree: true, attributes: true,
      attributeFilter: ['role','aria-modal','aria-hidden','hidden','inert','open','data-state','data-scroll-locked','class','style']});
    function destroy() {
      destroyed = true; clearWork(); observer.disconnect(); listeners.forEach(remove => remove());
      phase = 'idle'; checkpoint = candidate = lastGood = null; conceal(false);
    }
    return {check, remember, reset, destroy, get blocked() { return phase !== 'idle'; },
      status: () => ({stage: phase, corrections, outcome})};
  }
  global.GTNextPreviewGuard = Object.freeze({create});
})(globalThis);
