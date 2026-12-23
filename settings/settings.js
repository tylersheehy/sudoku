/* Settings page: your account, keyboard shortcuts and board options. The account part is the window from
   shared/account-window.js, shown on the page instead. The theme choice is handled by shared/theme.js.
   Needs save-data.js, ranks.js, preferences.js and account-window.js. Load this file last. */
(() => {
'use strict';

const $ = (s) => document.querySelector(s);

/* ---------- Account ---------- */
$('#accountHere').append($('#accountText'), $('#accountNote'), $('#accountActions'), $('#accountStatus'));

async function showRank() {
  const [account, rank] = await Promise.all([SAVE_KEYS.account, SAVE_KEYS.rank].map(storeGet));
  const known = !!account?.token && Number.isInteger(rank?.points), line = $('#rankLine');
  line.hidden = !known;
  if (!known) return;
  const link = document.createElement('a');
  link.href = '../ranked/ranked.html';
  link.textContent = 'See your rank';
  line.replaceChildren(rankBadge(rank.points), ` ${rank.points.toLocaleString()} points. `, link);
}
showRank();
chrome.storage?.onChanged.addListener((changes) => { if (changes[SAVE_KEYS.account] || changes[SAVE_KEYS.rank]) showRank(); });

/* ---------- Keyboard ---------- */
const NAMES = { undo: 'Undo', erase: 'Erase', notes: 'Notes on or off', hint: 'Hint', pause: 'Pause or resume' };
const status = $('#keysStatus');
let waiting = ''; // the action whose new key is being chosen

for (const [action, name] of Object.entries(NAMES)) {
  const row = document.createElement('div');
  row.className = 'row';
  const label = document.createElement('span');
  label.textContent = name;
  const key = document.createElement('button');
  key.type = 'button';
  key.className = 'key';
  key.dataset.action = action;
  row.append(label, key);
  $('#keyRows').append(row);
}
function show() {
  for (const b of document.querySelectorAll('.key')) {
    const { action } = b.dataset, letter = preferences.keys[action].toUpperCase();
    b.textContent = waiting === action ? 'Press a letter' : letter;
    b.classList.toggle('waiting', waiting === action);
    b.setAttribute('aria-label', waiting === action ? `Press a letter for ${NAMES[action]}` : `${NAMES[action]}: ${letter}. Change`);
  }
  for (const name of Object.keys(OPTIONS)) $('#' + name).checked = preferences[name];
}

$('#keyRows').addEventListener('click', (e) => {
  const action = e.target.closest('.key')?.dataset.action;
  if (!action) return;
  waiting = waiting === action ? '' : action;
  status.textContent = waiting ? `Press a letter for ${NAMES[action]}, or Esc to keep the old one.` : '';
  show();
});
$('#keyRows').addEventListener('keydown', (e) => {
  if (!waiting || e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  const action = waiting, letter = e.key.toLowerCase();
  if (e.key === 'Escape') {
    waiting = '';
    status.textContent = '';
  } else if (!/^[a-z]$/.test(letter)) {
    status.textContent = 'Only the letters A to Z can be used.';
  } else {
    const used = Object.keys(NAMES).find((k) => k !== action && preferences.keys[k] === letter);
    if (used) {
      status.textContent = `${letter.toUpperCase()} is already used for ${NAMES[used]}. Press another letter.`;
    } else {
      waiting = '';
      savePreferences({ keys: { ...preferences.keys, [action]: letter } });
      status.textContent = `Saved. ${NAMES[action]} is now ${letter.toUpperCase()}.`;
    }
  }
  show();
});
// Leaving the button without choosing keeps the old key.
$('#keyRows').addEventListener('focusout', (e) => {
  if (waiting && e.target.dataset.action === waiting && document.hasFocus()) { waiting = ''; status.textContent = ''; show(); }
});
$('#keysReset').addEventListener('click', () => {
  waiting = '';
  savePreferences({ keys: { ...SHORTCUTS } });
  status.textContent = 'The original keys are back.';
});

/* ---------- Preferences ---------- */
$('#optionsForm').addEventListener('change', ({ target }) => {
  if (Object.hasOwn(OPTIONS, target.name)) savePreferences({ [target.name]: target.checked });
});
for (const form of document.querySelectorAll('.setpage form')) form.addEventListener('submit', (e) => e.preventDefault());
document.addEventListener('preferenceschange', show);
loadPreferences();
})();
