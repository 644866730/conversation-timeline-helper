/* Only a native update for this installed extension is evidence of availability. */
(function (root) {
  'use strict';
  const STORES = Object.freeze({
    plbppogkpcaodclgpghpboiijpbihbkc: 'Chrome Web Store',
    likbkmdilpnhppmjepjglegnobahphme: 'Microsoft Edge Add-ons'
  });
  const AVAILABLE = 'gtn:update:available', LATER = 'gtn:update:later';
  const DAY = 24 * 60 * 60 * 1000;
  // Chromium compares up to four numeric components, padding omitted ones with 0.
  function components(value) {
    if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(value)) return null;
    const parts = value.split('.').map(Number);
    return parts.every(n => n <= 65535) && parts.some(Boolean) ? parts : null;
  }
  function compare(a, b) {
    const x = components(a), y = components(b);
    if (!x || !y) return null;
    for (let i = 0; i < 4; i++) {
      const delta = (x[i] || 0) - (y[i] || 0);
      if (delta) return Math.sign(delta);
    }
    return 0;
  }
  function installation(runtime) {
    try {
      const id = runtime?.id;
      if (!Object.hasOwn(STORES, id)) return null;
      const installed = runtime.getManifest().version;
      return components(installed) ? {id, installed, store: STORES[id]} : null;
    } catch { return null; }
  }
  function sameInstall(info, value) {
    return !!info && value?.id === info.id && value.installed === info.installed;
  }
  function isNewer(info, value) {
    return sameInstall(info, value) && compare(value.version, info.installed) === 1;
  }
  function fresh(info, value, now = Date.now()) {
    return sameInstall(info, value) && Number.isSafeInteger(value.checkedAt) &&
      value.checkedAt <= now && now - value.checkedAt < DAY;
  }
  function pendingReminder(info, later, now = Date.now()) {
    return isNewer(info, later) && Number.isSafeInteger(later.until) &&
      later.until > now && later.until <= now + DAY;
  }
  function visible(info, value, later, now = Date.now()) {
    return isNewer(info, value) && fresh(info, value, now) &&
      !(pendingReminder(info, later, now) && compare(later.version, value.version) === 0);
  }
  const api = Object.freeze({AVAILABLE, LATER, DAY, compare, installation, sameInstall, isNewer, fresh, pendingReminder, visible});
  root.GTNextUpdates = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
