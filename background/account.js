// Signing in and out, and sending requests to the server. Nothing is sent before the player signs in.
// Saved: { token, id, nickname, expired }. The token is ours, not Google's.
const getAccount = async () => (await storeGet(SAVE_KEYS.account)) || {};
const setAccount = (account) => chrome.storage.local.set({ [SAVE_KEYS.account]: account });
const RANKED_KEYS = [SAVE_KEYS.ranked, SAVE_KEYS.ranked + '.unreadable', SAVE_KEYS.rankedResult, SAVE_KEYS.rank]; // these belong to one account
const setNickname = async (nickname) => setAccount({ ...await getAccount(), nickname });

// `status` is the server's reply, or 0 if it couldn't be reached.
class RequestError extends Error {
  constructor(status, reason, data = null) {
    super(reason);
    Object.assign(this, { status, reason, data });
  }
  // Worth trying again later without the player doing anything.
  get temporary() { return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500; }
}

async function request(method, path, { body, token } = {}) {
  const signedInWith = token === undefined ? (await getAccount()).token : token;
  const headers = {};
  if (signedInWith) headers.Authorization = 'Bearer ' + signedInWith;
  if (body) headers['Content-Type'] = 'application/json';
  let reply;
  try {
    reply = await fetch(SERVER + path, {
      method, headers, body: body && JSON.stringify(body), credentials: 'omit', signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    throw new RequestError(0, 'offline');
  }
  const data = await reply.json().catch(() => null);
  const account = await getAccount();
  // The player may have signed out, or in as someone else, while this was on its way.
  const current = signedInWith && account.token === signedInWith;
  const renewed = reply.headers.get('X-Session-Token');
  if (renewed && current) await setAccount({ ...account, token: renewed });
  if (reply.status === 401 && current) await setAccount({ ...account, token: '', expired: true });
  if (!reply.ok) throw new RequestError(reply.status, data?.error || 'error', data);
  if (!data) throw new RequestError(502, 'unreadable reply');
  return data;
}

async function signIn() {
  let google;
  try {
    // "openid" only identifies the account. We never ask Google for a name or an email address.
    google = (await chrome.identity.getAuthToken({ interactive: true, scopes: ['openid'] })).token;
    if (!google) throw new Error('No token');
  } catch (err) {
    const cancelled = /did not approve|cancel|closed/i.test(err.message);
    if (!cancelled) console.warn('Google sign-in failed:', err);
    throw new RequestError(400, cancelled ? 'cancelled' : 'google');
  }
  try {
    const { token, user_id: id = 0, nickname = '' } = await request('POST', '/v1/auth/google', { body: { token: google }, token: '' });
    await inTurn(async () => { // so a request made for the previous account can't save its answer afterwards
      const before = await getAccount();
      // What was synced before only means something for the same account.
      if (!id || before.id !== id) await chrome.storage.local.remove([SAVE_KEYS.sync, ...RANKED_KEYS, ...(before.id ? [SAVE_KEYS.results] : [])]);
      await setAccount({ token, id, nickname: nickname || (id && before.id === id ? before.nickname : '') || '' });
    });
  } finally {
    chrome.identity.removeCachedAuthToken({ token: google }).catch(() => {}); // it is only needed once
  }
}

// Keeps the account's number, so signing in again carries on where syncing stopped.
async function signOut() {
  const { id = 0, nickname = '' } = await getAccount();
  await setAccount({ token: '', id, nickname });
}
async function deleteAccount() {
  await request('DELETE', '/v1/me');
  await chrome.storage.local.remove([SAVE_KEYS.account, SAVE_KEYS.sync, SAVE_KEYS.results, ...RANKED_KEYS]);
}
