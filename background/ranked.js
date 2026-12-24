// Ranked games: starting one, sending how it ended, and the player's rank. The game itself is played and saved by
// the game page. Everything here works from storage, because Chrome may stop this script at any time.
// Saved: { id, state: 'waiting' | 'sent' | 'refused', reason, result }, for the game with that id.
const RANKED_ENDINGS = ['won', 'failed', 'gaveup'];
const storeRanked = (id, state, more = {}) => {
  const result = { id, state, ...more };
  const player = more.result?.player;
  // Together, so a page never sees the result with the old rank.
  return chrome.storage.local.set({ [SAVE_KEYS.rankedResult]: result, ...(player && { [SAVE_KEYS.rank]: player }) })
    .then(() => result);
};
const canWait = (err) => err instanceof RequestError && (err.temporary || err.status === 401);

async function requireSignIn() {
  if (!(await getAccount()).token) throw new RequestError(401, 'sign in required');
}

// What the server needs to know about a finished game, or null if the save can't be read.
async function rankedEnding(record) {
  const { id } = record.game;
  if (record.status === 'gaveup') return { game_id: id, give_up: true };
  const game = readRecord(record);
  if (!game) return null;
  const { offset, rankedOffset = offset } = await getSync();
  return { game_id: id, move_log: toHex(game.moves), finished_at: game.lastMoveAt + rankedOffset };
}

// The functions below are called one at a time (see inTurn in cloud.js), so no game is sent twice at once.

// Sends the finished game on the board, unless that was done already. Returns null if there is none.
// Throws if it has to wait; it is still saved as waiting then.
async function sendRanked() {
  const record = await storeGet(SAVE_KEYS.ranked);
  if (!record?.game || !RANKED_ENDINGS.includes(record.status)) return null;
  const { id } = record.game, known = await storeGet(SAVE_KEYS.rankedResult);
  if (known?.id === id && known.state !== 'waiting') return known;
  const body = await rankedEnding(record);
  if (!body) return storeRanked(id, 'refused', { reason: 'unreadable save' });
  if (known?.id !== id) await storeRanked(id, 'waiting');
  await requireSignIn();
  let result;
  try {
    result = await request('POST', '/v1/ranked/finish', { body });
  } catch (err) {
    if (!(err instanceof RequestError) || canWait(err)) throw err;
    return storeRanked(id, 'refused', { reason: err.reason });
  }
  return storeRanked(id, 'sent', { result });
}

// The same, for a page that wants to show the result. A game that has to wait is not an error.
async function finishRanked() {
  try {
    const result = await sendRanked();
    if (result) return result;
  } catch (err) {
    if (!canWait(err)) throw err;
    await catchUpSoon();
    return storeGet(SAVE_KEYS.rankedResult);
  }
  throw new RequestError(400, 'not finished');
}

// level: where a new player chose to start, 1 (Medium) to 3 (Expert). The server ignores it for everyone else.
async function startRanked(level = 0) {
  await requireSignIn();
  await sendRanked(); // the server wouldn't start another game before this one is over
  const game = await request('POST', '/v1/ranked/start', { body: { one_mistake: true, ...(level && { level }) } });
  // How far this computer's clock is behind the server's. Making the puzzle can take seconds, and the server reads
  // its clock after that, so unlike in syncAll only the arrival counts.
  const rankedOffset = game.server_time - Date.now();
  await saveSync({ ...await getSync(), rankedOffset });
  await chrome.storage.local.set({ [SAVE_KEYS.rank]: game.player });
  // The server refused how this game ended, so it is still open. Forget that ending, or a new one would never be sent.
  if ((await storeGet(SAVE_KEYS.rankedResult))?.id === game.game_id) {
    await chrome.storage.local.remove([SAVE_KEYS.ranked, SAVE_KEYS.rankedResult]);
  }
  return {
    id: game.game_id, startedAt: game.started_at - rankedOffset, diff: LEVEL_IDS[game.difficulty],
    clues: game.clues, solution: game.solution, player: game.player,
    oneMistake: !!game.one_mistake, // false for a game started by version 1.2.0
  };
}

async function getRanked() {
  await requireSignIn();
  const reply = await request('GET', '/v1/ranked?limit=50');
  if (reply.player) await chrome.storage.local.set({ [SAVE_KEYS.rank]: reply.player });
  return reply;
}
