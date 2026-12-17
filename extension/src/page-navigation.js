/* MAIN-world optional accelerator: read the virtual list's layout for an exact key.
 * Never invoke website virtualizer functions, start an index target, load data,
 * request authentication/history, or install a timer. The isolated controller
 * verifies the real DOM; an accepted offset is NOT a successful navigation.
 */
(function () {
  'use strict';
  if (window.top !== window) return;
  const BUS = 'gtn-navigation-v2', HOST = 'gpt-timeline-next-root';
  globalThis.__GTNextPageNavigation?.destroy();
  const data = (o,k) => { try { return Object.getOwnPropertyDescriptor(o,k)?.value; } catch { return undefined; } };
  const prop = (o,k) => { for (let i=0;o&&i<3;i++,o=Object.getPrototypeOf(o)) { const v=data(o,k); if(v!==undefined)return v; } };
  const route = () => location.origin + location.pathname;
  const post = m => window.postMessage({bus:BUS,from:'page',...m},location.origin==='null'?'*':location.origin);
  const validKeys = a => Array.isArray(a)&&a.length<=32&&a.every(s=>typeof s==='string'&&s.length<=512);
  function frameOf(scroller) {
    const rect = scroller.getBoundingClientRect();
    return [scroller.scrollTop,scroller.scrollHeight,scroller.clientHeight,scroller.clientWidth,rect.top,rect.left];
  }
  function virtualOffset(main, requestedKeys) {
    const rows = [...main.querySelectorAll('[data-virtualized-turn] [data-turn-key]')].filter(node =>
      !node.closest('[hidden], [inert], [aria-hidden="true"], [role="dialog"]'));
    const seed = rows.at(-1), scroller = seed?.closest('.thread-scroll-container');
    if (!scroller?.clientHeight) return null;
    const frame = frameOf(scroller);
    const anchors = new Map();
    for (const node of rows.slice(-8)) {
      if (node.closest('.thread-scroll-container') !== scroller) continue;
      const rect = node.closest('[data-virtualized-turn]').getBoundingClientRect();
      if (rect.height > 4) anchors.set(node.getAttribute('data-turn-key'), {
        top: frame[0] + rect.top - frame[4] - scroller.clientTop, height: rect.height
      });
    }
    if (!anchors.size) return null;
    const requested = new Set(requestedKeys);
    const property = Object.getOwnPropertyNames(seed).find(key => key.startsWith('__reactFiber$'));
    const head = data(seed, property), hostProps = data(seed, property?.replace('Fiber', 'Props'));
    const alternate = data(head, 'alternate');
    let fiber = hostProps && data(alternate, 'memoizedProps') === hostProps &&
      data(head, 'memoizedProps') !== hostProps ? alternate : head;
    for (let depth = 0; fiber && depth < 28; depth++, fiber = data(fiber, 'return')) {
      const props = data(fiber, 'memoizedProps');
      if (!Array.isArray(data(props, 'rows')) || typeof data(props, 'getRowKey') !== 'function') continue;
      for (let hook = data(fiber, 'memoizedState'), n = 0; hook && n < 110; n++, hook = data(hook, 'next')) {
        const layout = data(data(hook, 'memoizedState'), 'current');
        const keys = data(layout, 'turnKeys'), offsets = data(layout, 'topOffsetsPx'), heights = data(layout, 'heightsPx');
        const total = data(layout, 'totalHeightPx');
        if (!Number.isFinite(total) || !Array.isArray(keys) || !Array.isArray(offsets) || !Array.isArray(heights) ||
            keys.length !== offsets.length || keys.length !== heights.length || keys.length > 20000) continue;
        let offset, origin, matches = 0, aligned = true;
        for (let i = 0; i < keys.length; i++) {
          const key = data(keys, i), top = data(offsets, i), height = data(heights, i), anchor = anchors.get(key);
          if (requested.has(key)) {
            if (offset !== undefined && Math.abs(offset - top) > 2) { aligned = false; break; }
            offset = top;
          }
          if (!anchor || !Number.isFinite(top) || !Number.isFinite(height) || Math.abs(anchor.height - height) > 6) continue;
          const shift = anchor.top - top;
          if (origin !== undefined && Math.abs(shift - origin) > 5) { aligned = false; break; }
          origin = shift;
          matches++;
        }
        // The current DOM must confirm that this geometry uses the same coordinate system.
        if (aligned && matches >= Math.min(2, anchors.size) && Number.isFinite(offset) && offset >= 0 && offset <= total &&
            Math.abs(total + origin - frame[1]) <= Math.max(800, frame[2])) {
          return {accepted:true, offset:offset + origin, frame, layout:'virtual-turns'};
        }
      }
    }
    return null;
  }
  function seek(m) {
    // ChatGPT may cache the previous main before the current one in DOM order.
    const main=Array.from(document.querySelectorAll('main, [role="main"], #thread')).find(node =>
      !node.closest('[hidden], [inert], [aria-hidden="true"], [role="dialog"]') &&
      node.checkVisibility({checkVisibilityCSS:true,contentVisibilityAuto:false}));
    if(!main)return{accepted:false,reason:'no-main'};
    const virtual = virtualOffset(main, m.keys);
    if (virtual) return virtual;
    const selector='[data-turn-key], [data-turn], [data-message-author-role], [data-content-search-unit-key]';
    const messages=Array.from(main.querySelectorAll(selector)).filter(n=>!n.closest('nav,aside,form,[role="dialog"],#'+HOST));
    const seeds=[main,...messages.slice(0,12),...messages.slice(-6)],queue=[],seenNodes=new Set(),seen=new WeakSet();
    for(let e of seeds)for(let depth=0;e&&depth<7;e=e.parentElement,depth++) {
      if(seenNodes.has(e))continue;seenNodes.add(e);
      for(const k of Object.getOwnPropertyNames(e))if(/^__react(Fiber|Props|InternalInstance|Container)\$/.test(k))queue.push([data(e,k),0]);
    }
    const start=performance.now(),preferred=['memoizedState','memoizedProps','ref','current','return','child','sibling','next','virtualizer','virtualizerRef','listRef','scrollRef','value'];
    // Descriptor-only traversal: do not invoke app getters, callbacks or methods.
    for(let i=0;i<queue.length&&i<4500&&performance.now()-start<55;i++) {
      const [o,depth]=queue[i];
      if(!o||typeof o!=='object'||o instanceof Node||seen.has(o))continue;seen.add(o);
      const scroller=prop(o,'scrollElement'),measurements=prop(o,'measurementsCache');
      const correct=Array.isArray(measurements)&&scroller instanceof Element&&!scroller.closest(selector)&&
        (scroller.contains(main)||messages.filter(e=>scroller.contains(e)).length>=Math.min(2,messages.length||2));
      if(correct) {
        for(let n=0;n<Math.min(measurements.length,100000)&&performance.now()-start<95;n++) {
          const entry=data(measurements,n),key=prop(entry,'key'),offset=prop(entry,'start');
          if(!['string','number'].includes(typeof key)||!m.keys.includes(String(key))||!Number.isFinite(offset))continue;
          // Only the isolated controller can still own this jump. Send enough
          // geometry to reject offsets for a different or moved scroll root.
          return {accepted:true,offset,frame:frameOf(scroller)};
        }
      }
      if(depth>17||queue.length>14000)continue;
      for(const k of preferred){const v=data(o,k);if(v&&typeof v==='object')queue.push([v,depth+1]);}
      let entries;try{entries=Object.entries(Object.getOwnPropertyDescriptors(o));}catch{continue;}
      for(const[k,d]of entries.slice(0,60)) {
        if(preferred.includes(k)||/^(stateNode|_owner|updateQueue|dependencies|cache|client|session|auth|token|children)$/i.test(k))continue;
        if(d.value&&typeof d.value==='object'&&(/^\d+$/.test(k)||/^(?:.*Ref|.*Virtualizer|list|virtual|scroll|handle|instance)$/i.test(k)))queue.push([d.value,depth+1]);
      }
    }
    return{accepted:false,reason:'no-exact-measurement'};
  }
  function receive(event) {
    if(event.source!==window||event.origin!==location.origin)return;
    const m=event.data;
    if(m?.bus!==BUS||m.from!=='content'||typeof m.requestId!=='string'||!/^[a-f\d]{24,64}$/.test(m.requestId))return;
    if(document.getElementById(HOST)?.hasAttribute('data-preview-blocked'))return;
    if(m.type!=='measure'||m.route!==route()||!document.getElementById(HOST)||document.hidden||
      !Number.isFinite(m.deadline)||Date.now()>m.deadline||m.deadline>Date.now()+2000||!validKeys(m.keys))return;
    if(document.fullscreenElement||Array.from(document.querySelectorAll('[aria-modal="true"], dialog[open]')).some(n=>{
      const r=n.getBoundingClientRect(),s=getComputedStyle(n);
      return!n.closest('[hidden], [aria-hidden="true"]')&&r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.opacity!=='0';
    }))return;
    let result;try{result=seek(m);}catch{result={accepted:false,reason:'helper-error'};}
    post({requestId:m.requestId,route:m.route,...result});
  }
  window.addEventListener('message',receive);
  globalThis.__GTNextPageNavigation={destroy(){
    window.removeEventListener('message',receive);
  }};
})();
