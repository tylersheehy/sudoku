// Persistence via chrome.storage.local (extension) or localStorage (standalone web app), shared by every page.
// Values saved by older extension versions in localStorage are migrated on first read.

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
  // Only used after signing in (see background/ or shared/web-cloud.js):
  account: 'sudoku.account.v1',   // who is signed in
  sync: 'sudoku.sync.v1',         // what has been synced
  results: 'sudoku.results.v1',   // finished dailies for the leaderboard (kept before signing in too, but not sent)
  ranked: 'sudoku.ranked.v1',     // the ranked game on the board
  rankedResult: 'sudoku.ranked-result.v1', // whether that game reached the server, and what it earned
  rank: 'sudoku.rank.v1',         // the player's rank, as the server last told us
  retry: 'sudoku.retry.v1',       // minutes until the next try after the server couldn't be reached
  beforeSignIn: 'sudoku.before-sign-in.v1', // this computer's scores from before an account's replaced them
};

const { storeGet, storeSet, storeSetAsync, storeRemove, onStoreChanged } = (() => {
  const hasChromeStore = typeof chrome !== 'undefined' && !!chrome?.storage?.local;

  function readLocal(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? undefined : JSON.parse(raw);
    } catch (err) {
      return undefined;
    }
  }

  function emitChange(changes) {
    if (!Object.keys(changes).length) return;
    window.dispatchEvent(new CustomEvent('sudoku:store', { detail: changes }));
  }

  async function storeGet(key) {
    if (!hasChromeStore) {
      const value = readLocal(key);
      return value === undefined ? null : value;
    }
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

  async function storeSetAsync(key, value) {
    if (hasChromeStore) {
      await chrome.storage.local.set({ [key]: value });
      return;
    }
    const oldValue = readLocal(key);
    localStorage.setItem(key, JSON.stringify(value));
    emitChange({ [key]: { oldValue, newValue: value } });
  }

  function storeSet(key, value) {
    try {
      storeSetAsync(key, value).catch((err) => console.error('storage write failed:', err));
    } catch (err) {
      // Storage may be unavailable in restricted contexts; nothing is saved then.
    }
  }

  async function storeRemove(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    if (hasChromeStore) {
      await chrome.storage.local.remove(list);
      return;
    }
    const changes = {};
    for (const key of list) {
      const oldValue = readLocal(key);
      try {
        if (localStorage.getItem(key) !== null) {
          localStorage.removeItem(key);
          changes[key] = { oldValue, newValue: undefined };
        }
      } catch (err) {
        console.error('storage remove failed:', err);
      }
    }
    emitChange(changes);
  }

  function onStoreChanged(fn) {
    if (hasChromeStore) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local') fn(changes);
      });
      return;
    }
    window.addEventListener('sudoku:store', (e) => {
      if (e.detail) fn(e.detail);
    });
    window.addEventListener('storage', (e) => {
      if (!e.key) return;
      let oldValue, newValue;
      try { oldValue = e.oldValue === null ? undefined : JSON.parse(e.oldValue); } catch (err) { /* ignore */ }
      try { newValue = e.newValue === null ? undefined : JSON.parse(e.newValue); } catch (err) { /* ignore */ }
      fn({ [e.key]: { oldValue, newValue } });
    });
  }

  return { storeGet, storeSet, storeSetAsync, storeRemove, onStoreChanged };
})();
