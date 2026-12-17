/* A print preview receives one user-selected snapshot directly from its source tab. */
(function (root) {
  'use strict';
  async function open(meta, entries) {
    const ticket = crypto.randomUUID(), page = chrome.runtime.getURL('print/index.html');
    let timer;
    function cleanup() {
      clearTimeout(timer);
      chrome.runtime.onConnect.removeListener(connect);
    }
    function* packets() {
      yield {meta};
      for (const {heading, body} of entries) {
        yield {heading};
        for (let offset = 0; offset < body.length;) {
          let end = Math.min(body.length,offset + 64 * 1024);
          const last = body.charCodeAt(end - 1);
          if (end < body.length && last >= 0xd800 && last <= 0xdbff) end--;
          yield {chunk:body.slice(offset,end)};
          offset = end;
        }
      }
      yield {done:true};
    }
    function connect(port) {
      if (port.name !== ticket || port.sender?.id !== chrome.runtime.id || port.sender.url?.split('#')[0] !== page) return;
      cleanup();
      const stream = packets();
      port.onMessage.addListener(() => {
        const next = stream.next();
        if (next.done) port.disconnect();
        else port.postMessage(next.value);
      });
      port.onDisconnect.addListener(() => stream.return());
    }
    chrome.runtime.onConnect.addListener(connect);
    timer = setTimeout(cleanup,60000);
    try {
      const response = await chrome.runtime.sendMessage({type:'GTN_OPEN_PDF',ticket});
      if (!response?.ok) throw new Error('Print preview unavailable');
    } catch (error) { cleanup(); throw error; }
  }
  root.GTNextPDF = Object.freeze({open});
})(globalThis);
