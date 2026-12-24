/* Shared: talks to the server through the extension background worker (background/cloud.js), or through
   shared/web-cloud.js when running as a standalone web app. Nothing is sent unless the player has signed in. */
'use strict';

const { askCloud, syncNow } = (() => {
  const isExtensionContext = typeof chrome !== 'undefined' && !!chrome?.runtime?.id && typeof chrome.runtime.sendMessage === 'function';
  const webCloudUrl = document.currentScript ? new URL('web-cloud.js', document.currentScript.src).href : '../shared/web-cloud.js';
  let webCloudLoading = null;

  async function loadWebCloud() {
    if (!webCloudLoading) webCloudLoading = import(webCloudUrl);
    return webCloudLoading;
  }

  // Resolves with the answer. Throws an Error with `status` (0 if the server couldn't be reached) and `reason`.
  async function askCloud(cloud, details = {}) {
    if (isExtensionContext) {
      const answer = await chrome.runtime.sendMessage({ cloud, ...details });
      if (answer?.ok) return answer.data;
      throw Object.assign(new Error(answer?.reason || 'error'), { status: answer?.status ?? -1, reason: answer?.reason || 'error' });
    }
    const { webAskCloud } = await loadWebCloud();
    return webAskCloud(cloud, details);
  }

  // Fetch changes from other computers when the player comes to a page, and send this one's when they leave.
  function syncNow() {
    if (isExtensionContext) {
      askCloud('sync').catch(() => {});
      return;
    }
    // Guests in standalone web mode don't need to load web-cloud.js or trigger network traffic.
    storeGet(SAVE_KEYS.account)
      .then((account) => { if (account?.token) return askCloud('sync'); })
      .catch(() => {});
  }

  document.addEventListener('visibilitychange', syncNow);
  window.addEventListener('online', syncNow);
  syncNow();
  return { askCloud, syncNow };
})();
