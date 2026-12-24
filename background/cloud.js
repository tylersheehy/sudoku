// Decides when to talk to the server: soon after a change, when a page is opened or hidden, and again later if
// it couldn't be reached. Chrome may stop this script at any time, so everything it needs is in storage.
const ALARM = 'cloud', SOONEST = 0.5, LATEST = 60; // minutes

// One thing at a time, in order.
let last = Promise.resolve();
function inTurn(task) {
  const done = last.then(task);
  last = done.catch(() => {});
  return done;
}

// Sends what is waiting and fetches what is new. Never throws; tries again later if that could help.
async function catchUp() {
  if (!(await getAccount()).token) return;
  try {
    let rankedError = null;
    // First, because the server only trusts a finish time that is less than a minute old.
    await sendRanked().catch((err) => { rankedError = err; });
    if (rankedError?.status === 401) return; // wait for the player to sign in again
    await sendResults(await syncAll());
    if (rankedError) throw rankedError;
    await chrome.storage.local.remove(SAVE_KEYS.retry);
  } catch (err) {
    if (!(err instanceof RequestError)) console.error('Syncing failed:', err);
    if (err.status === 401) return; // wait for the player to sign in again
    const minutes = Math.min(LATEST, 2 * (await storeGet(SAVE_KEYS.retry) || SOONEST));
    await chrome.storage.local.set({ [SAVE_KEYS.retry]: minutes });
    await chrome.alarms.create(ALARM, { delayInMinutes: minutes });
  }
}
async function catchUpSoon() {
  if (!(await getAccount()).token || await chrome.alarms.get(ALARM)) return;
  await chrome.alarms.create(ALARM, { delayInMinutes: SOONEST });
}
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === ALARM) inTurn(catchUp); });

// Pages save to storage as they always have. This notices, so they don't need to know about the server.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (Object.values(PROGRESS).some((key) => changes[key])) inTurn(async () => { if (await noteProgress()) await catchUpSoon(); });
  if (changes[SAVE_KEYS.game]) inTurn(catchUpSoon);
  if (RANKED_ENDINGS.includes(changes[SAVE_KEYS.ranked]?.newValue?.status)) {
    inTurn(finishRanked).catch((err) => { if (!(err instanceof RequestError)) console.error('Sending a ranked game failed:', err); });
  }
  for (const { key } of DAILY_SLOTS) {
    if (changes[key]?.newValue) inTurn(() => dailyChanged(changes[key].oldValue, changes[key].newValue));
  }
});
async function dailyChanged(before, now) {
  const game = readRecord(now);
  if (!game) return;
  if (game.status === 'won') {
    await keepResult(game);
    if (before?.status !== 'won') return catchUp();
  } else if (before?.day !== now.day && !now.fromCloud && (await getAccount()).token) {
    // Tells the server when the puzzle was first opened, which is when its clock starts.
    await request('GET', `/v1/daily?day=${game.day}&difficulty=${game.difficulty}`).catch(() => {});
  }
  return catchUpSoon();
}

// What the pages can ask for (askCloud in shared/cloud.js).
const COMMANDS = {
  sync: () => inTurn(catchUp),
  signIn: () => signIn().then(() => { inTurn(catchUp); }), // not in turn: it waits for the player
  signOut: () => inTurn(signOut),
  deleteAccount: () => inTurn(deleteAccount),
  nickname: async ({ nickname }) => setNickname((await request('PUT', '/v1/me/nickname', { body: { nickname } })).nickname),
  leaderboard: ({ day, difficulty }) => request('GET', `/v1/leaderboard?day=${day}&difficulty=${difficulty}`),
  ranked: () => inTurn(getRanked),
  rankedStart: ({ level }) => inTurn(() => startRanked(level)),
  rankedFinish: () => inTurn(finishRanked),
  report: ({ user }) => request('POST', '/v1/leaderboard/report', { body: { user_id: user } }),
};
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const command = Object.hasOwn(COMMANDS, message?.cloud) ? COMMANDS[message.cloud] : null;
  if (!command || sender.id !== chrome.runtime.id) return false;
  (async () => {
    try {
      reply({ ok: true, data: await command(message) ?? null });
    } catch (err) {
      if (!(err instanceof RequestError)) console.error(err);
      reply({ ok: false, status: err.status ?? -1, reason: err.reason || 'error' });
    }
  })();
  return true; // the reply comes later
});
