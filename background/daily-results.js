// Finished daily puzzles waiting to go on the leaderboard. They are kept for a week, so a puzzle solved offline
// or before signing in is sent later. Saved by "<day>-<level number>":
//   { day, difficulty, finishedAt, moves, state: 'waiting' | 'sent' | 'refused', reason, result }
const RESULT_DAYS = 7;
const getResults = async () => (await storeGet(SAVE_KEYS.results)) || {};
const saveResults = (results) => chrome.storage.local.set({ [SAVE_KEYS.results]: results });

// Called one at a time (see inTurn in cloud.js), so two finished puzzles can't overwrite each other.
async function keepResult(game) {
  const results = await getResults(), key = `${game.day}-${game.difficulty}`;
  if (results[key]) return;
  for (const [k, r] of Object.entries(results)) if (Date.now() - r.finishedAt > (RESULT_DAYS + 1) * 86400000) delete results[k];
  const { day, difficulty, lastMoveAt: finishedAt } = game;
  results[key] = game.tooManyMoves
    ? { day, difficulty, finishedAt, state: 'refused', reason: 'too many moves' }
    : { day, difficulty, finishedAt, moves: toHex(game.moves), state: 'waiting' };
  await saveResults(results);
}

async function sendResults(clockOffset) {
  const results = await getResults();
  for (const r of Object.values(results)) {
    if (r.state !== 'waiting') continue;
    try {
      r.result = await request('POST', '/v1/daily/submit',
        { body: { day: r.day, difficulty: r.difficulty, finished_at: r.finishedAt + clockOffset, move_log: r.moves } });
      r.state = 'sent';
    } catch (err) {
      if (!(err instanceof RequestError) || err.temporary || err.status === 401) throw err; // still waiting
      Object.assign(r, { state: 'refused', reason: err.reason });
    }
    delete r.moves;
    await saveResults(results);
  }
}
