/* Register both MV3 listeners synchronously, including the existing PDF tab router. */
'use strict';
importScripts('../print/open.js', 'update-core.js');

(() => {
  const U = globalThis.GTNextUpdates, {runtime, storage} = chrome;
  const info = U.installation(runtime);
  if (!info) return; // Unpacked, test or unrecognised installations have no verified store.
  const {id, installed} = info;
  const sessionKey = 'gtn:update:check';
  let checking, generation = 0, writes = Promise.resolve();

  // Serialise the two storage areas with install cleanup. A late local write
  // must never overwrite a newer download event or remove its signal.
  function enqueue(job) {
    const work = writes.then(job);
    writes = work.catch(() => {});
    return work;
  }

  // Session storage is private to extension pages. A local change wakes any
  // already-open directories. Never restore an offer solely from disk at startup.
  function remember(version) {
    const record = {id, installed, checkedAt:Date.now(), version};
    return enqueue(async () => {
      await storage.session.set({[sessionKey]:record});
      try {
        if (version) await storage.local.set({[U.AVAILABLE]:record});
        else await storage.local.remove(U.AVAILABLE);
      } catch { /* A full local area cannot invalidate the browser's session result. */ }
      return version ? record : null;
    });
  }
  runtime.onUpdateAvailable?.addListener(({version} = {}) => {
    if (U.compare(version, installed) !== 1) return;
    generation++;
    void remember(version);
  });
  runtime.onInstalled?.addListener(() => {
    // An update or rollback invalidates an old reminder, even if the browser
    // restores settings. Do not clear a new offer received during startup.
    void enqueue(async () => {
      const data = await storage.local.get([U.AVAILABLE,U.LATER]);
      const old = [U.AVAILABLE,U.LATER].filter(k => data[k] && !U.sameInstall(info,data[k]));
      if (old.length) return storage.local.remove(old);
    });
  });

  async function readSession() {
    await writes;
    const record = (await storage.session.get(sessionKey))[sessionKey];
    return U.fresh(info,record) ? record : null;
  }
  async function check() {
    const start = generation;
    const cached = await readSession();
    if (cached) return U.isNewer(info,cached) ? cached : null;
    // A directory/settings open or the user's one-shot reminder can initiate
    // this fallback. No checks on chat load, navigation or recurring timers.
    if (!runtime.requestUpdateCheck) return null;
    if (start !== generation) return readSession();
    let result;
    try { result = await runtime.requestUpdateCheck(); } catch { /* Offline or unavailable. */ }
    // The browser can dispatch a download event before answering this request.
    if (start !== generation) return readSession();
    const version = result?.version ?? result?.details?.version;
    const offer = await remember(result?.status === 'update_available' && U.compare(version,installed) === 1
      ? version : null);
    return start === generation ? offer : readSession();
  }
  runtime.onMessage.addListener((message,sender,respond) => {
    if (sender?.id !== id || message?.type !== 'GTN_UPDATE_STATUS') return;
    const open = message.open === true;
    const work = open ? (checking ||= check().finally(() => { checking = null; })) : readSession();
    work.then(record => respond(U.isNewer(info,record) ? record : null), () => respond(null));
    return true;
  });
})();
