// Persistence via chrome.storage.local, shared by every page.
// Values saved by older versions in localStorage are migrated on first read.

// The names everything is saved under, in one place so every page agrees.
const SAVE_KEYS = {
  game: 'sudoku.game.v2',         // the game in progress
  oldGame: 'pencilmark.game.v1',  // the same, from version 1.0.x (see game/save-upgrade.js)
  daily: 'sudoku.daily.v1.',      // the latest daily puzzle of each level; the level's name is added to the end
  scores: 'pencilmark.scores.v1', // top 50 scores
  stats: 'pencilmark.stats.v1',   // puzzles solved, best score and fastest time per level
  lessons: 'sudoku.learn.v1',     // which lessons are done
  streak: 'sudoku.daily-streak.v1', // days in a row the daily puzzle was solved: { day, count, best }
  preferences: 'sudoku.preferences.v1', // keyboard shortcuts and board options (see preferences.js)
  // Only used after signing in (see background/):
  account: 'sudoku.account.v1',   // who is signed in
  sync: 'sudoku.sync.v1',         // what has been synced
  results: 'sudoku.results.v1',   // finished dailies for the leaderboard (kept before signing in too, but not sent)
  ranked: 'sudoku.ranked.v1',     // the ranked game on the board
  rankedResult: 'sudoku.ranked-result.v1', // whether that game reached the server, and what it earned
  rank: 'sudoku.rank.v1',         // the player's rank, as the server last told us
  retry: 'sudoku.retry.v1',       // minutes until the next try after the server couldn't be reached
  beforeSignIn: 'sudoku.before-sign-in.v1', // this computer's scores from before an account's replaced them
};

async function storeGet(key) {
  try {
    const got = await chrome.storage.local.get(key);
    if (got[key] !== undefined) return got[key];
  } catch (err) {
    console.error('storage read failed:', err);
    return null;
  }
  // One-time migration from localStorage.
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const value = JSON.parse(raw);
    await chrome.storage.local.set({ [key]: value });
    localStorage.removeItem(key);
    return value;
  } catch (err) {
    return null;
  }
}

function storeSet(key, value) {
  try {
    chrome.storage.local.set({ [key]: value }).catch((err) => console.error('storage write failed:', err));
  } catch (err) {
    // chrome.storage is missing when a page is opened directly as a file; nothing is saved then.
  }
}
