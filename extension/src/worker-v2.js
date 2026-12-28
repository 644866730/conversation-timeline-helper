/* Distinct MV3 entry so in-place upgrades cannot reuse a cached 1.x worker. */
importScripts('background.js');

// Only open our own extension page. The fragment holds a tab ID and opaque
// fingerprints, never excerpt text, address, title or a user-entered label.
importScripts('core.js', 'workspace-core.js');
chrome.runtime.onMessage.addListener((message,sender,respond) => {
  if (message?.type !== 'GTN_OPEN_LIBRARY' || sender?.id !== chrome.runtime.id ||
      !Number.isInteger(sender.tab?.id) || sender.frameId !== 0 ||
      GTNextCore.platformFromURL(sender.url) === 'unknown') return;
  let fragment = '';
  if (message.key != null) {
    if (sender.tab.incognito || !GTNextWorkspaceCore.belongs(message.key,sender.url) || !/^[0-9a-f]{16}$/.test(message.stamp)) return;
    fragment = '#edit/'+sender.tab.id+'/'+message.key+'/'+message.stamp;
  }
  // Keep the editor with its source conversation in multi-window browsers.
  const tab = {url:chrome.runtime.getURL('popup/library.html')+fragment, openerTabId:sender.tab.id};
  if (Number.isInteger(sender.tab.windowId)) tab.windowId = sender.tab.windowId;
  chrome.tabs.create(tab)
    .then(() => respond({ok:true}),() => respond({ok:false}));
  return true;
});
