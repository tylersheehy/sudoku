// Experimental observations only. A production server must verify tokens independently.
export async function observe(identity, client, request) {
  const { token } = await identity.getAuthToken({ interactive: true, scopes: ['openid'] });
  if (!token) return { error: 'Chrome did not issue a token.' };
  try {
    const response = await request('https://oauth2.googleapis.com/tokeninfo', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/x-www-form-urlencoded' },
      cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return { error: 'Google token check failed (HTTP ' + response.status + ').' };
    const info = await response.json();
    if (info.aud !== client) return { error: info.aud ? 'Wrong audience.' : 'Missing audience.' };
    if (info.azp && info.azp !== client) return { error: 'Wrong authorized client.' };
    if (!Number.isFinite(Number(info.expires_in)) || Number(info.expires_in) <= 0) return { error: 'Invalid expiry.' };
    if (info.scope?.trim() !== 'openid') return { error: 'Unexpected or missing scope.' };
    if (typeof info.sub !== 'string' || !info.sub.trim()) return { error: 'Missing account identifier.' };
    return { subject: info.sub, digest: await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)) };
  } finally {
    await identity.removeCachedAuthToken({ token });
  }
}

export function compare(first, second) {
  const next = new Uint8Array(second.digest);
  if (new Uint8Array(first.digest).every((value, i) => value === next[i])) {
    return 'Inconclusive. Google returned the same token. Reload and try later.';
  }
  if (first.subject !== second.subject) return 'Account identifiers differed. Reload and use the same account twice.';
  return 'Passed. Two distinct tokens had the same account identifier and the correct audience.';
}

if (globalThis.document) {
  const start = globalThis.document.querySelector('#start');
  const result = globalThis.document.querySelector('#result');
  const api = globalThis.chrome;
  let first;
  start.addEventListener('click', async () => {
    start.disabled = true;
    result.textContent = 'Waiting for Chrome and Google…';
    try {
      const observation = await observe(api.identity, api.runtime.getManifest().oauth2.client_id, fetch);
      if (observation.error) {
        result.textContent = observation.error;
      } else if (!first) {
        first = observation;
        start.textContent = 'Check 2 of 2';
        result.textContent = 'First check passed. Use the same account again.';
        start.disabled = false;
        return;
      } else {
        result.textContent = compare(first, observation);
      }
    } catch {
      result.textContent = 'Check interrupted. Confirm Chrome sign-in, consent and connectivity, then reload.';
    }
    first = undefined;
    start.textContent = 'Reload to repeat';
  });
}
