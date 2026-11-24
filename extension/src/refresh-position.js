/* Reveal the latest turn on reload until it settles or the reader takes over. */
(function () {
  'use strict';
  if (window.top !== window || location.hash ||
      performance.getEntriesByType('navigation')[0]?.type !== 'reload') return;

  const initialURL = location.href;
  const controller = new AbortController();
  const inputOptions = {capture: true, passive: true, signal: controller.signal};
  const quietMs = 450, verifyMs = 5000, maxDirectWrites = 2;
  const startupMs = 25000, stepQuietMs = 350, tailHandoffMs = 800, mountVerifyMs = 12000;
  const readingKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab', 'Escape']);
  let checkTimer;
  let publish = () => {};
  let state = {stage: 'waiting', reason: 'startup', attempts: 0};
  function report(stage, reason, attempts = state.attempts) {
    if (state.stage === stage && state.reason === reason && state.attempts === attempts) return;
    state = {stage, reason, attempts};
    publish(state);
  }
  function cancel(reason = 'cancelled', stage = 'skipped') {
    if (controller.signal.aborted) return;
    controller.abort();
    clearTimeout(checkTimer);
    report(stage, reason);
  }
  function onInput(event) {
    if (event.isTrusted && (event.type !== 'keydown' || readingKeys.has(event.key))) cancel('manual-input');
  }
  for (const type of ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown']) {
    window.addEventListener(type, onInput, inputOptions);
  }
  window.addEventListener('hashchange', () => { if (location.hash) cancel('url-anchor'); }, inputOptions);
  window.addEventListener('pagehide', () => cancel('page-left'), inputOptions);

  function start({getLatestTarget, isCurrent, isPaused, isLatestMounted, onStatus}) {
    const A = globalThis.GTNextAdapter;
    publish = onStatus;
    publish(state);
    let previous = null;
    let stableSince = 0;
    let verifyUntil = null;
    let pausedAt = null;
    let deadline = performance.now() + startupMs;
    let progress = null;
    let alignedTurn = null;
    let lastStep = null;
    let nativeJumpRoot = null;
    let lastWrite = -Infinity;
    function check() {
      if (controller.signal.aborted) return;
      if (location.hash || !isCurrent()) { cancel('conversation-changed'); return; }
      const now = performance.now();
      if (document.hidden || isPaused()) {
        pausedAt ??= now;
        report('waiting', document.hidden ? 'background' : 'overlay');
        previous = null;
      } else {
        if (pausedAt !== null) {
          deadline += now - pausedAt;
          if (verifyUntil !== null) verifyUntil += now - pausedAt;
        }
        pausedAt = null;
        checkPosition(now);
        if (now >= deadline) cancel('startup-timeout');
      }
      if (!controller.signal.aborted) checkTimer = setTimeout(check, state.reason === 'generation-active' ? 250 : 100);
    }
    function checkPosition(now) {
      const target = getLatestTarget();
      const chat = A.platform() === 'chatgpt' ? A.chatGPTRefreshView(target) : null;
      if (!chat && !target?.isConnected) {
        previous = null;
        report('waiting', 'no-messages');
        return;
      }
      const root = chat?.root || A.findScrollParent(target);
      const {min, max} = A.scrollBounds(root);
      if (!chat && max - min <= 4) {
        // Skeletons and early partial turns may all fit before the real thread arrives.
        previous = null;
        report('waiting', 'no-scroll-range');
        return;
      }
      const position = A.scrollTop(root);
      const tail = tailState(chat?.control);
      const next = {root, viewport: root.clientHeight, min, max, position, tail,
        turn: chat?.turn, key: chat?.key, anchor: chat?.anchor, pending: chat?.pending, awaitingReply: chat?.awaitingReply};
      if (!previous || Math.abs(previous.position - position) > 2 ||
          Object.keys(next).some(key => key !== 'position' && next[key] !== previous[key])) {
        previous = next;
        stableSince = now;
      }
      if (chat) {
        advanceChat(next, chat, now);
        return;
      }
      if (now - stableSince < quietMs) return;
      verifyUntil ??= now + verifyMs;
      if (Math.abs(max - position) <= 2) {
        if (now >= verifyUntil) cancel('at-end', 'done');
        else report('checking', 'at-end');
        return;
      }
      if (state.attempts >= maxDirectWrites) {
        if (now >= verifyUntil) cancel('website-moved');
        return;
      }

      // max is the physical bottom for ordinary and column-reverse containers.
      move(root, max, 'landed', now);
    }
    function tailState(control) {
      const hidden = control?.getAttribute('aria-hidden');
      if (hidden === 'true') return 'end';
      return hidden === 'false' || isUsableTail(control) ? 'more' : null;
    }
    function isUsableTail(control) {
      return control?.isConnected && !control.disabled &&
        !control.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]') &&
        control.checkVisibility({visibilityProperty: true, opacityProperty: true});
    }
    function readableEnd({root, anchor, composer}, position, min, max) {
      if (!anchor) return max;
      const box = anchor.getBoundingClientRect();
      if (box.height <= 0) return max;
      const top = A.viewportTop(root);
      const bottom = top + root.clientHeight;
      const composerTop = composer?.getBoundingClientRect().top;
      const edge = composerTop > top + 48 && composerTop < bottom ? composerTop : bottom;
      const shift = max - position;
      if (box.bottom - shift >= top + Math.min(24, box.height) && box.top - shift < edge - 8) return max;
      // A pending status or short final reply can sit above a large reserved turn spacer.
      return Math.min(max, Math.max(min, position + box.bottom - edge + 16));
    }
    function advanceChat(view, chat, now) {
      const {root, viewport, position, min, max, tail, turn, key} = view;
      if (!progress || progress.root !== root || progress.turn !== turn || progress.key !== key ||
          position > progress.position + 2 || max > progress.max + 2) {
        progress = {root, turn, key, position, max};
        deadline = now + startupMs;
      }
      const physicalEnd = Math.abs(max - position) <= 2;
      const latestMounted = isLatestMounted();
      const sameTurn = alignedTurn?.root === root && alignedTurn.turn === turn && alignedTurn.key === key;
      const confirmedTail = physicalEnd && tail !== 'more';
      const knownTail = confirmedTail || sameTurn || chat.streaming || latestMounted === true;
      const end = knownTail ? readableEnd(chat, position, min, max) : max;
      const usingAnchor = end !== max;
      alignedTurn = usingAnchor || (knownTail && chat.pending) ? {root, turn, key} : null;
      if (knownTail && Math.abs(end - position) <= 2) {
        // An empty assistant body or a short first batch can precede a delayed mount.
        const verification = chat.awaitingReply || max - min <= 4 ? mountVerifyMs : verifyMs;
        if (chat.pending) {
          deadline = now + startupMs;
          report('checking', 'generation-active');
        } else if (latestMounted === false) {
          report('waiting', 'latest-not-mounted');
        } else if (now - stableSince >= verification) {
          cancel('at-end', 'done');
        } else {
          report('checking', 'at-end');
        }
        return;
      }
      if (now - stableSince < stepQuietMs && !(chat.pending && now - lastWrite >= 250)) return;
      const sameStart = lastStep?.root === root && lastStep.turn === turn && lastStep.key === key &&
        Math.abs(lastStep.end - end) <= 2 && Math.abs(lastStep.position - position) <= 2;
      const repeats = sameStart ? lastStep.repeats + 1 : 1;
      // At a provisional end, or far above it, let the site's own latest-message control resolve the window.
      const useNative = tail === 'more' && latestMounted !== true && !usingAnchor &&
        (end - position > (latestMounted === false ? 3 : 12) * viewport || repeats > 3 ||
        (physicalEnd && now - stableSince >= tailHandoffMs));
      if (useNative && nativeJumpRoot !== root && isUsableTail(chat.control)) {
        nativeJumpRoot = root;
        chat.control.click();
        recordMove('native-latest', now);
        return;
      }
      if ((physicalEnd && !usingAnchor) || repeats > 3) {
        report('waiting', physicalEnd ? 'native-tail-pending' : 'native-tail-stalled');
        return;
      }
      // Advance through overlapping viewports so the website can mount the next messages.
      const distance = end - position;
      const step = latestMounted === true && !chat.pending && repeats === 1 ? distance :
        Math.sign(distance) * Math.min(Math.abs(distance), Math.max(1, Math.floor(viewport * .78)));
      lastStep = {root, turn, key, end, position, repeats};
      move(root, position + step, usingAnchor ? 'revealing-latest' : 'advancing', now);
    }
    function move(root, top, reason, now) {
      if (A.isDocumentScroller(root)) window.scrollTo({top, behavior: 'instant'});
      else root.scrollTo({top, behavior: 'instant'});
      recordMove(reason, now);
    }
    function recordMove(reason, now) {
      lastWrite = now;
      previous = null;
      report('checking', reason, state.attempts + 1);
    }
    document.addEventListener('visibilitychange', () => {
      clearTimeout(checkTimer);
      check();
    }, {signal: controller.signal});
    check();
  }

  globalThis.GTNextRefreshPosition = Object.freeze({initialURL, start, cancel, status: () => ({...state})});
})();
