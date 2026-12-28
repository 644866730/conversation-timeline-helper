/* Click-to-reveal navigation. Idle = zero page movement. Only an explicit jump
 * starts bounded native scrolling/pagination; every success is DOM-verified.
 * This module never requests conversation data and never changes the chat URL.
 */
(function (global) {
  'use strict';
  const P = global.GTNextNavigationCore, A = global.GTNextAdapter;
  const BUS = 'gtn-navigation-v2';
  function create(hooks) {
    let task = null, destroyed = false, points = new Map(), previousRoot = null;
    let last = {stage: 'idle', method: '', steps: 0, reason: '', durationMs: 0};
    const pending = new Map(), listeners = [];
    const currentRoute = () => location.origin + location.pathname;
    const emit = (stage, extra = {}) => { last = {...last, stage, ...extra}; hooks.progress?.({...last}); };
    const requestId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
    const post = m => window.postMessage({bus: BUS, from: 'content', ...m}, location.origin === 'null' ? '*' : location.origin);
    function receive(event) {
      if (event.source !== window || event.origin !== location.origin) return;
      const m = event.data;
      if (m?.bus !== BUS || m.from !== 'page' || m.route !== currentRoute()) return;
      pending.get(m.requestId)?.(m);
    }
    window.addEventListener('message', receive);
    // Own cancellation at the earliest page capture boundary. A website may
    // stop a wheel/touch event before it reaches the controller's document
    // listener; the navigator must not depend on that listener for ownership.
    const readingKeys = new Set(['Escape','ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' ','Spacebar']);
    function interaction(event) {
      if (event.type === 'keydown' && !readingKeys.has(event.key)) return;
      if (event.type === 'pointermove' && !event.buttons) return;
      const path = event.composedPath?.() || [];
      // Preserve the shadow controller's Escape semantics and let the explicit
      // Cancelling/retrying buttons receive their clicks before the notice disappears.
      if (event.key === 'Escape' && path.some(node => node?.id === 'gpt-timeline-next-root')) return;
      if (['pointerdown','pointermove','touchstart','touchmove'].includes(event.type) &&
          path.some(node => ['cancel-jump','retry-jump'].includes(node?.dataset?.action))) return;
      cancel('user');
    }
    for (const type of ['wheel','touchstart','touchmove','pointerdown','pointermove','keydown']) {
      window.addEventListener(type,interaction,{capture:true,passive:true});
      listeners.push(() => window.removeEventListener(type,interaction,true));
    }
    function cancel(reason = 'user') {
      if (!task) return;
      const t = task; task = null; t.controller.abort();
      // Cancelling is pure teardown. The reader's input owns the next move.
      emit('cancelled', {reason, durationMs: Math.round(performance.now() - t.started)});
    }
    function valid(t) {
      return !destroyed && task === t && !t.controller.signal.aborted && !document.hidden && hooks.enabled() && hooks.route() === t.route;
    }
    function sleep(t, ms) {
      if (!valid(t)) return Promise.resolve(false);
      return new Promise(resolve => {
        let timer;
        const done = () => { clearTimeout(timer); t.controller.signal.removeEventListener('abort',done); resolve(valid(t)); };
        timer = setTimeout(done, ms); t.controller.signal.addEventListener('abort',done,{once: true});
      });
    }
    const getItem = key => P.resolveItem(hooks.items(),key);
    function scroll(root, position) {
      const b = A.scrollBounds(root), top = Math.max(b.min,Math.min(b.max,position));
      const options = {top, behavior: 'instant'};
      if (A.isDocumentScroller(root)) window.scrollTo(options); else root.scrollTo(options);
    }
    function viewport(root) { return A.isDocumentScroller(root) ? innerHeight : root.clientHeight; }
    const clearance = root => Math.max(20, 84 - A.viewportTop(root));
    const virtualChat = root => root.matches?.('.thread-scroll-container') && !!root.querySelector('[data-virtualized-turn]');
    function land(t, root, top) {
      const start = A.scrollTop(root), distance = top - start;
      if (Math.abs(distance) <= 1) return true;
      // On ChatGPT's document-level snap layout, writes from the animation
      // frame of a previous jump can be rolled back before the next paint.
      // Issue a single cancellable write in a fresh task, leaving CSS intact.
      if (A.isDocumentScroller(root) && getComputedStyle(root).scrollSnapType !== 'none') {
        return sleep(t,0).then(ready => {
          if (!ready || !valid(t)) return false;
          if (!root.isConnected || Math.abs(A.scrollTop(root) - start) > 2) {
            cancel('scroll-changed'); return false;
          }
          scroll(root,top);
          return true;
        });
      }
      // A mounted target can still trigger a window change. ChatGPT rolls
      // back intermediate frames as it sizes the newly mounted turns. Never
      // override an unexpected scroll: avoid that animation in the first place.
      const edge = hooks.items().at(distance > 0 ? -1 : 0);
      const virtualBoundary = !edge?.target?.isConnected && virtualChat(root);
      if (t.anchor || virtualBoundary || t.method !== 'direct' || !hooks.motion?.() ||
          Math.abs(distance) < 24 || Math.abs(distance) > viewport(root) * 1.25) {
        scroll(root, top);
        return true;
      }
      return new Promise(resolve => {
        const since = performance.now(), duration = Math.min(190, 105 + Math.abs(distance) * .12);
        let frame, expected = start;
        const complete = ok => {
          cancelAnimationFrame(frame);
          t.controller.signal.removeEventListener('abort', abort);
          resolve(ok);
        };
        const abort = () => complete(false);
        function tick(now) {
          if (!valid(t)) { complete(false); return; }
          if (!root.isConnected || Math.abs(A.scrollTop(root) - expected) > 2) { cancel('scroll-changed'); return; }
          const fraction = Math.max(0, Math.min(1, (now - since) / duration));
          scroll(root, start + distance * (1 - (1 - fraction) ** 3));
          expected = A.scrollTop(root);
          if (fraction < 1) frame = requestAnimationFrame(tick);
          else complete(true);
        }
        t.controller.signal.addEventListener('abort', abort, {once:true});
        frame = requestAnimationFrame(tick);
      });
    }
    function measure(root, node) { return node.getBoundingClientRect().top - A.viewportTop(root) + A.scrollTop(root); }
    function record(items) {
      const live = items.filter(m => m.target?.isConnected);
      if (!live.length) return;
      const root = A.findScrollParent(live[0].target), measured = new Map(live.map(m => [m.key, measure(root,m.target)]));
      // Adjust previous checkpoints for a stable prepend/layout shift, but never
      // treat a checkpoint as proof that the requested message is mounted.
      if (root === previousRoot) {
        const deltas = live.filter(m => points.has(m.key)).map(m => measured.get(m.key) - points.get(m.key).y);
        const shift = P.stableShift(deltas);
        if (shift !== null && Math.abs(shift) > 1) for (const p of points.values()) p.y += shift;
      }
      previousRoot = root;
      for (const m of live) points.set(m.key, {y: measured.get(m.key)});
    }
    function frameOf(root) {
      const rect = root.getBoundingClientRect();
      return [A.scrollTop(root),root.scrollHeight,root.clientHeight,root.clientWidth,rect.top,rect.left];
    }
    const sameFrame = (a,b) => Array.isArray(b) && b.length===a.length && a.every((n,i) => Number.isFinite(b[i]) && Math.abs(n-b[i])<=2);
    const mountedKeys = items => items.filter(item => item.target?.isConnected).map(item => item.key).join('|');
    // Called only during the seek of an absent message. A virtual window
    // can shrink and grow back *between* samples, adjusting scrollTop as
    // the target mounts. Accept that shift only when the exact new target
    // is visible in this root, then let align verify its actual position.
    function revealed(t, root) {
      const node = getItem(t.key)?.target;
      if (!node?.isConnected || !virtualChat(root) || !root.contains(node)) return false;
      const rect = node.getBoundingClientRect(), top = A.viewportTop(root);
      return rect.bottom > rect.top && rect.bottom > top && rect.top < top + viewport(root);
    }
    async function waitAfterMove(t,root,ms,pageBefore=null) {
      const {scrollHeight,clientHeight} = root;
      const position = A.scrollTop(root);
      if (!await sleep(t,ms)) return false;
      // A native prepend can resize or replace the scroll container. Only
      // compare positions while the same coordinate system still applies.
      if (!root.isConnected || root!==A.findConversationScroller() || root.scrollHeight!==scrollHeight ||
          root.clientHeight!==clientHeight || Math.abs(A.scrollTop(root)-position)<=2) return true;
      if (pageBefore!==null || virtualChat(root)) {
        hooks.scan(); if (!valid(t)) return false;
        if ((pageBefore!==null && mountedKeys(hooks.items())!==pageBefore) || revealed(t,root)) return true;
      }
      // Wheel motion consumed by an earlier site handler or a continuing
      // touch gesture may move this viewport without reaching our listeners.
      cancel('scroll-changed'); return false;
    }
    async function nativeSeek(t, item) {
      if (hooks.platform?.() === 'gemini' || (!hooks.platform && A.platform() === 'gemini')) return false;
      const keys = P.identities(item).slice(0,32);
      const root = A.findConversationScroller();
      if (!keys.length || !root?.isConnected || A.isDocumentScroller(root)) return false;
      const frame = frameOf(root), id = requestId();
      const result = await new Promise(resolve => {
        let timer;
        const done = value => {
          clearTimeout(timer); pending.delete(id); t.controller.signal.removeEventListener('abort',abort);
          resolve(value);
        };
        const abort = () => done({accepted: false});
        pending.set(id,done); timer = setTimeout(abort,400);
        t.controller.signal.addEventListener('abort',abort,{once: true});
        post({type:'measure',requestId:id,route:currentRoute(),deadline:Date.now()+700,keys});
      });
      if (!valid(t)) return false;
      // A user or site might scroll without delivering a gesture to the
      // extension. A late measurement must not override that movement.
      const currentFrame = frameOf(root);
      if (root!==A.findConversationScroller() || !root.isConnected || Math.abs(currentFrame[0] - frame[0]) > 2) {
        cancel('scroll-changed'); return false;
      }
      if (!sameFrame(frame,currentFrame) || !result.accepted || !sameFrame(frame,result.frame) || !Number.isFinite(result.offset)) return false;
      const {min,max} = A.scrollBounds(root);
      if (result.offset < min || result.offset > max + viewport(root)) return false;
      t.method = 'native'; emit('locating', {method:'native'});
      hooks.direction?.(Math.sign(result.offset-frame[0]));
      const virtual = result.layout === 'virtual-turns';
      scroll(root, result.offset - (t.offset ?? clearance(root)));
      let landed = frameOf(root);
      for (let i=0;i<7 && valid(t);i++) {
        await sleep(t,virtual ? 75 : 130); if (!valid(t)) break;
        hooks.scan(); if (!valid(t)) return false;
        const current = frameOf(root);
        if (root!==A.findConversationScroller() || !root.isConnected ||
            (Math.abs(current[0]-landed[0])>2 && (!virtual || sameFrame(landed.slice(1),current.slice(1))) && !revealed(t,root))) {
          cancel('scroll-changed'); return false;
        }
        if (getItem(t.key)?.target?.isConnected && (!virtual || sameFrame(landed,current))) return true;
        landed = current;
      }
      return false;
    }
    function loadButton(root, sign) {
      const main = A.conversationScope();
      if (!main) return null;
      const scope = root instanceof Element && root.contains(main) ? root : main;
      const older = /^(?:load|show) (?:earlier|older|previous|more) messages(?:[.…]+)?$|^(?:加载|显示)(?:更早|之前|更多)(?:的)?消息[。.…]*$/i;
      const newer = /^(?:load|show) (?:newer|next) messages(?:[.…]+)?$|^(?:加载|显示)(?:更新|后续)(?:的)?消息[。.…]*$/i;
      return Array.from(scope.querySelectorAll('button, [role="button"]')).find(b =>
        !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.getClientRects().length &&
        !b.closest('form,nav,aside,[role="dialog"],user-query,model-response,[data-message-author-role],[data-turn],[data-turn-key],#gpt-timeline-next-root') &&
        (sign < 0 ? older : newer).test((b.getAttribute('aria-label') || b.textContent || '').trim()));
    }
    function landing(t) {
      const item = getItem(t.key);
      if (!item?.target?.isConnected) return null;
      const section = t.anchor?.(item), node = section || item.target;
      const root = A.findScrollParent(section ? item.target : node), bounds = A.scrollBounds(root);
      const y = A.scrollTop(root), edge = A.viewportTop(root), rect = node.getBoundingClientRect();
      const local = rect.top - edge;
      // Preserve a manually saved place inside a long answer across reflow.
      const offset = t.offset < 0 && Number.isFinite(t.relativeHeight) && t.relativeHeight > 0 ?
        Math.max(1-rect.height,t.offset * rect.height / t.relativeHeight) : t.offset ?? clearance(root);
      // A physical edge inside a paged transcript may replace the entire
      // mounted window. Leave a small inset only on the side with missing
      // history. True first/last messages must be able to reach the edge.
      let {min,max} = bounds;
      if (t.offset == null && max - min > 20) {
        const all = hooks.items();
        if (y + local - offset <= min + 6 && !all[0]?.target?.isConnected) min += 6;
        if (y + local - offset >= max - 6 && !all.at(-1)?.target?.isConnected) max -= 6;
      }
      return {root, y, local, height:root.scrollHeight, viewport:viewport(root), section:!!section,
        destination: Math.max(min, Math.min(max, y + local - offset)),
        visible: rect.bottom > rect.top && rect.bottom > edge && local < viewport(root)};
    }
    // ChatGPT can briefly shrink the virtual list below the requested scrollTop
    // while replacing rows. Observe the browser hitting that smaller maximum,
    // even if the spacer grows back before the normal verification pass.
    async function verifyLanding(t, goal, landedAt) {
      const {root} = goal;
      if (!virtualChat(root)) return await sleep(t,80) ? {clamped:false} : null;
      let frame, witness;
      const sample = () => {
        if (!valid(t) || !root.isConnected || viewport(root) !== goal.viewport) return;
        if (root.scrollHeight >= goal.height) return;
        const max = A.scrollBounds(root).max;
        if (landedAt <= max + 2 || Math.abs(A.scrollTop(root) - max) > 2) return;
        const at = landing(t);
        if (at?.root === root && at.visible && revealed(t,root)) witness = at;
      };
      const tick = () => { sample(); if (!witness && valid(t)) frame = requestAnimationFrame(tick); };
      tick();
      try {
        if (!await sleep(t,80)) return null;
        sample();
        if (!witness) return {clamped:false};
        // Never report the temporary bottom as a successful landing.
        if (!await sleep(t,96)) return null;
        return {clamped:true, witness};
      } finally { cancelAnimationFrame(frame); }
    }
    async function align(t) {
      // Recheck preview/route ownership immediately before the first write.
      if (!valid(t)) return false;
      hooks.scan(); if (!valid(t)) return false;
      // Re-resolve the exact key after each rendering pass, including
      // chapter links and recycled rows.
      let goal = landing(t);
      for (let pass = 0; goal && pass < 3; pass++) {
        const {root, destination} = goal;
        if (!valid(t)) return false;
        if (!pass) {
          if (!await land(t,root,destination) || !valid(t)) return false;
        } else scroll(root,destination);
        const landedAt = A.scrollTop(root);
        const verification = await verifyLanding(t,goal,landedAt);
        if (!verification || !valid(t)) return false;
        hooks.scan(); if (!valid(t)) return false;
        const actual = landing(t);
        if (!actual || actual.root !== root || !root.isConnected) return false;
        const expectedLocal = goal.local + goal.y - landedAt;
        const drift = Math.abs(actual.local - expectedLocal);
        // Native scroll anchoring may shift both scrollTop and the absolute
        // message position by the same amount during a prepend. Any other
        // unobserved scroll belongs to the reader and must never be undone.
        const witness = verification.witness;
        const clamped = verification.clamped && actual.visible && actual.viewport === goal.viewport &&
          revealed(t,root) && (Math.abs(actual.y - witness.y) <= 2 ||
            (actual.height !== witness.height && Math.abs(actual.local - witness.local) <= 4));
        if (!clamped && Math.abs(actual.y - landedAt) > 2 && (actual.height === goal.height || drift > 4)) {
          cancel('scroll-changed'); return false;
        }
        if (Math.abs(actual.y - actual.destination) <= 3 && actual.visible) {
          t.sectionLocated = actual.section;
          return true;
        }
        // Correct only a measured layout change while the click still owns
        // the viewport. A blocked scroll or continuous churn must fail safely.
        if (!clamped && drift <= 2 && actual.height === goal.height) return false;
        goal = actual;
      }
      return false;
    }
    async function jump(key, {anchor, offset, relativeHeight} = {}) {
      cancel('superseded');
      if (destroyed || !hooks.enabled()) return {ok:false, reason:'disabled'};
      hooks.scan(); const original=getItem(key);
      if (!original) return {ok:false,reason:'not-observed'};
      const t={key:original.key,route:hooks.route(),controller:new AbortController(),started:performance.now(),
        method:original.target?.isConnected?'direct':'scroll',anchor,offset,relativeHeight};
      task=t; emit('locating',{method:t.method,steps:0,reason:'',durationMs:0});
      let reason='timeout', previousSign=null, scale=1, lastFingerprint='', progressAt=performance.now(), buttonAt=0, step=0, lastPosition=null;
      try {
        if (!original.target?.isConnected) {
          await nativeSeek(t,original);
          if (!valid(t)) return {ok:false,reason:'cancelled'};
          hooks.scan(); if (!valid(t)) return {ok:false,reason:'cancelled'};
          // Fast checkpoint only once; later progress follows actual mounted IDs.
          if (!getItem(t.key)?.target?.isConnected) {
            t.method='scroll';
            const p=points.get(t.key), root=A.findConversationScroller(), bounds=A.scrollBounds(root);
            if (p && Number.isFinite(p.y) && p.y>=bounds.min && p.y<=bounds.max+viewport(root)) {
              const live=hooks.items().filter(m=>m.target?.isConnected), sign=P.direction(getItem(t.key),live);
              const current=A.scrollTop(root), dest=Math.max(bounds.min,Math.min(bounds.max,p.y-90));
              if (sign && Math.sign(dest-current)===sign && Math.abs(dest-current)>viewport(root)) {
                const pageBefore=dest===bounds.min || dest===bounds.max ? mountedKeys(live) : null;
                hooks.direction?.(sign); scroll(root,dest);
                await waitAfterMove(t,root,250,pageBefore);
              }
            }
          }
        }
        while (valid(t) && performance.now()-t.started<P.LIMITS.timeout && step<P.LIMITS.steps) {
          hooks.scan(); if (!valid(t)) break;
          const target=getItem(t.key);
          if (!target) { reason='not-observed'; break; }
          if (target.target?.isConnected) {
            const aligned = await align(t);
            if (!valid(t)) break;
            // A bounded verification failure must not restart the seek loop.
            if (!aligned) { reason='target-moved'; break; }
            const item=getItem(t.key); task=null;
            emit('success',{method:t.method,steps:step,reason:'',durationMs:Math.round(performance.now()-t.started)});
            return {ok:true,item,sectionLocated:t.sectionLocated};
          }
          if (!valid(t)) break;
          const all=hooks.items(), live=all.filter(m=>m.target?.isConnected), root=A.findConversationScroller();
          const bounds=A.scrollBounds(root), position=A.scrollTop(root), view=viewport(root);
          const fingerprint=live.map(m=>m.key).join('|')+':'+Math.round(root.scrollHeight);
          if (fingerprint!==lastFingerprint || (lastPosition!==null && Math.abs(position-lastPosition)>4)) {
            progressAt=performance.now(); lastFingerprint=fingerprint;
          }
          if (performance.now()-progressAt>P.LIMITS.stalled) { reason='stalled'; break; }
          let sign=P.direction(target,live);
          if (sign===null) { emit('locating',{method:t.method,steps:step}); await sleep(t,240); step++; continue; }
          if (previousSign && sign!==previousSign) scale=Math.max(.15,scale*.5);
          previousSign=sign; hooks.direction?.(sign);
          const dest=P.stepPosition(position,bounds,view,sign,scale), atBoundary=Math.abs(dest-position)<3;
          const pageBefore=atBoundary || dest===bounds.min || dest===bounds.max ? mountedKeys(live) : null;
          if (atBoundary) {
            const button=loadButton(root,sign);
            if (button && performance.now()-buttonAt>1400) { buttonAt=performance.now(); button.click(); }
            // Let native lazy loading finish instead of treating an unchanged
            // scrollHeight as end of history. Do NOT nudge endlessly at a boundary.
            if (performance.now()-progressAt>1800 && !t.nudgedFor?.has(fingerprint+sign)) {
              t.nudgedFor ||= new Set(); t.nudgedFor.add(fingerprint+sign);
              scroll(root,position-sign*Math.min(60,view*.1));
              if (!await waitAfterMove(t,root,100,pageBefore)) break;
              scroll(root,sign<0?A.scrollBounds(root).min:A.scrollBounds(root).max);
            }
            if (!await waitAfterMove(t,root,360,pageBefore)) break;
          } else {
            scroll(root,dest);
            if (!await waitAfterMove(t,root,P.LIMITS.poll,pageBefore)) break;
          }
          if (!valid(t)) break;
          lastPosition=position; step++; emit('locating',{method:t.method,steps:step});
        }
        if (!valid(t)) return {ok:false,reason:'cancelled'};
        task=null; emit('failed',{reason,steps:step,durationMs:Math.round(performance.now()-t.started)});
        return {ok:false,reason};
      } catch {
        if (!valid(t)) return {ok:false,reason:'cancelled'};
        task=null; emit('failed',{reason:'page-error',steps:step,durationMs:Math.round(performance.now()-t.started)});
        return {ok:false,reason:'page-error'};
      }
    }
    function reset() { cancel('reset'); points.clear(); previousRoot=null; last={stage:'idle',method:'',steps:0,reason:'',durationMs:0}; }
    function destroy() { destroyed=true; cancel('destroyed'); window.removeEventListener('message',receive); listeners.forEach(remove=>remove()); for (const fn of pending.values()) fn({accepted:false}); pending.clear(); points.clear(); previousRoot=null; }
    return {jump,cancel,reset,record,destroy,status:()=>({...last}),get busy(){return !!task;}};
  }
  global.GTNextNavigation=Object.freeze({create});
})(globalThis);
