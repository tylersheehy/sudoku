/* Shared: asks the background script to talk to the server (background/cloud.js). Pages never contact it themselves.
   Nothing is sent unless the player has signed in. */
'use strict';

// Resolves with the answer. Throws an Error with `status` (0 if the server couldn't be reached) and `reason`.
async function askCloud(cloud, details = {}) {
  const answer = await chrome.runtime.sendMessage({ cloud, ...details });
  if (answer?.ok) return answer.data;
  throw Object.assign(new Error(answer?.reason || 'error'), { status: answer?.status ?? -1, reason: answer?.reason || 'error' });
}

// Fetch changes from other computers when the player comes to a page, and send this one's when they leave.
const syncNow = () => { askCloud('sync').catch(() => {}); };
document.addEventListener('visibilitychange', syncNow);
window.addEventListener('online', syncNow);
syncNow();
