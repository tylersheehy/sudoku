/* Shared: the player's keyboard shortcuts and board options, chosen on the Settings page and kept on this computer.
   The theme is separate (theme.js), because it has to be known before the page is drawn. Needs save-data.js. */
'use strict';

// Each shortcut is one letter. Digits, arrow keys, Backspace and Ctrl+Z always work and can't be changed.
const SHORTCUTS = { undo: 'z', erase: 'e', notes: 'n', hint: 'h', pause: 'p' };
const OPTIONS = {
  highlightLines: true, // shade the selected cell's row, column and box
  highlightSame: true,  // shade cells with the same digit as the selected one
  showClock: true,
  pauseAway: true,      // pause an ordinary game when its tab is hidden
  sound: false,         // tactile Web Audio board sounds (off by default)
};

// Anything missing or damaged falls back to the default. Two actions never share a letter.
function cleanPreferences(saved) {
  const options = Object.fromEntries(Object.entries(OPTIONS).map(([k, on]) => [k, typeof saved?.[k] === 'boolean' ? saved[k] : on]));
  const keys = Object.fromEntries(Object.keys(SHORTCUTS).map((k) => [k, String(saved?.keys?.[k] ?? '').toLowerCase()]));
  const letters = Object.values(keys);
  const valid = letters.every((k) => /^[a-z]$/.test(k)) && new Set(letters).size === letters.length;
  return { ...options, keys: valid ? keys : { ...SHORTCUTS } };
}

let preferences = cleanPreferences(null);
// Pages listen for "preferenceschange" on the document. It also fires when another tab changes something.
async function loadPreferences() {
  preferences = cleanPreferences(await storeGet(SAVE_KEYS.preferences));
  document.dispatchEvent(new Event('preferenceschange'));
}
function savePreferences(changes) {
  preferences = cleanPreferences({ ...preferences, ...changes });
  storeSet(SAVE_KEYS.preferences, preferences);
  document.dispatchEvent(new Event('preferenceschange'));
}
onStoreChanged((changes) => { if (changes[SAVE_KEYS.preferences]) loadPreferences(); });
