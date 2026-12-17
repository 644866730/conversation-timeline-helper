/* Only route the preview tab. Message bodies go directly to the preview over a tab port. */
'use strict';
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'GTN_OPEN_PDF' || sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
      !Number.isInteger(sender.tab?.id) || !/^[a-f0-9-]{36}$/.test(message.ticket) ||
      !/^https:\/\/(?:chatgpt\.com|chat\.openai\.com|gemini\.google\.com)\//.test(sender.url || '')) return;
  const url = chrome.runtime.getURL('print/index.html') + '#' + sender.tab.id + '/' + message.ticket;
  chrome.tabs.create({url, openerTabId:sender.tab.id, windowId:sender.tab.windowId})
    .then(() => respond({ok:true}), () => respond({ok:false}));
  return true;
});
