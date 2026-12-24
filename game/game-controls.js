/* Game part 8 of 8: mouse and keyboard controls, the clock, and starting up. Load this file last. */
'use strict';

/* ---------- Events ---------- */
boardEl.addEventListener('click', (e) => {
  const c = e.target.closest('[data-i]');
  if (!c || S.busy) return;
  S.sel = +c.dataset.i;
  if (S.lockedDigit && active() && !locked(S.sel)) input(S.lockedDigit, S.notesMode);
  else render();
});

$('#tools').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tool]');
  if (!b || b.disabled) return;
  ({ undo, erase, notes: toggleNotes, hint })[b.dataset.tool]();
});
padEl.addEventListener('click', (e) => {
  const b = e.target.closest('.num');
  if (b && !b.disabled) input(+b.dataset.d, S.notesMode);
});
padEl.addEventListener('dblclick', (e) => {
  const b = e.target.closest('.num');
  if (!b || b.disabled || !active()) return;
  const d = +b.dataset.d;
  S.lockedDigit = S.lockedDigit === d ? 0 : d;
  render();
});
// Keep keyboard focus on the page when clicking tool buttons with a mouse.
document.querySelector('.panel').addEventListener('mousedown', (e) => {
  if (e.target.closest('.tool, .num')) e.preventDefault();
});

pauseBtn.addEventListener('click', () => pause(!S.paused));
$('#seg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-d]');
  if (b) startNew(b.dataset.d);
});
$('#newBtn').addEventListener('click', openNewMenu);
$('#giveBtn').addEventListener('click', () => {
  if (S.status !== 'playing' || S.busy) return;
  ask(S.ranked ? 'Give up? This counts as a loss, and the solution is shown.' : 'Reveal the solution? This ends the current game.', 'Give up', giveUp);
});
$('#confirmNo').addEventListener('click', closeAsk);
$('#confirmYes').addEventListener('click', () => { const fn = pending; closeAsk(); if (fn) fn(); });

$('#scoresBtn').addEventListener('click', openScores);
$('#scoresClose').addEventListener('click', closeScores);
$('#scoreFilter').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-f]');
  if (b) { scoreFilter = b.dataset.f; renderScores(); }
});

veilActions.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'resume') pause(false);
  else if (b.dataset.act === 'keep') keepPlaying();
  else if (b.dataset.act === 'reload') location.reload();
  else if (b.dataset.act === 'update') {
    if (typeof chrome !== 'undefined' && chrome?.tabs?.create) chrome.tabs.create({ url: 'chrome://extensions' });
    else location.reload();
  }
  else if (b.dataset.act === 'ranked' || (b.dataset.act === 'new' && S.ranked)) startRanked();
  else if (b.dataset.act === 'new') { if (S.day) newGame(S.diff, { day: S.day }); else openNewMenu(); }
});

function move(key) {
  if (S.busy) return;
  if (S.sel < 0) S.sel = 40;
  else {
    let r = ROW[S.sel], c = COL[S.sel];
    if (key === 'ArrowUp') r = Math.max(0, r - 1);
    if (key === 'ArrowDown') r = Math.min(8, r + 1);
    if (key === 'ArrowLeft') c = Math.max(0, c - 1);
    if (key === 'ArrowRight') c = Math.min(8, c + 1);
    S.sel = r * 9 + c;
  }
  render();
}

document.addEventListener('keydown', (e) => {
  if (newMenu.open || scoresModal.open) return; // these windows handle their own keys (Tab, Enter, Esc)
  if (e.metaKey || e.ctrlKey || e.altKey) {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    return;
  }
  const k = e.key;
  if (k === 'Escape') {
    if (!confirmEl.hidden) closeAsk();
    else if (S.paused) pause(false);
    else if (S.lockedDigit) { S.lockedDigit = 0; render(); }
    else if (S.sel >= 0) { S.sel = -1; render(); }
    return;
  }
  if (S.busy) return;
  const letter = k.toLowerCase(), { keys } = preferences;
  if (S.paused) { if (letter === keys.pause) pause(false); return; }
  if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); move(k); return; }
  if (e.repeat) return; // a held-down key only counts once (otherwise holding H would use every hint)
  const m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  if (m) {
    e.preventDefault();
    const d = +m[1];
    if (d === 0) erase();
    else input(d, S.notesMode !== e.shiftKey);
    return;
  }
  if (k === 'Backspace' || k === 'Delete' || letter === keys.erase) { e.preventDefault(); erase(); }
  else if (letter === keys.notes) toggleNotes();
  else if (letter === keys.hint) hint();
  else if (letter === keys.pause) pause(true);
  else if (letter === keys.undo || letter === 'u') undo(); // U too, unless it was given to something above
});

// Stop the clock when the tab is hidden, unless the player turned that off. In dailies and ranked games it always runs.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && active() && !nonStop() && preferences.pauseAway) pause(true);
});

// Chrome runs this only once a minute in a tab that has been hidden for a while, so count the time that has really
// passed. More than that means the computer was asleep, which doesn't count.
let countedTo = Date.now();
function secondsPassed() {
  const now = Date.now(), passed = Math.round((now - countedTo) / 1000);
  const normal = passed >= 0 && passed <= 90;
  countedTo = normal ? countedTo + passed * 1000 : now;
  return normal ? passed : 1;
}

setInterval(() => {
  if (clockRuns()) { S.seconds = nonStopSeconds(); renderTime(); closeLateRanked(); return; }
  if (nonStop() || !active()) { countedTo = Date.now(); return; }
  const passed = secondsPassed(), before = S.seconds;
  if (!passed || !engineAct('tick', -1, passed)) return;
  S.seconds += passed;
  renderTime();
  if (Math.floor(S.seconds / 5) > Math.floor(before / 5)) save();
}, 1000);

/* ---------- Boot ---------- */
// Opened from a lesson with #practice=<technique>, from the home page with #new=<level>,
// from the daily puzzles page with #daily=<day>-<level>, or with #ranked or #ranked=new for a ranked game
// (#ranked=new&level=<1 to 3> if a new player chose where to start).
(async () => {
  await Promise.all([loadRules(), loadScores(), loadPreferences()]);
  const [, day, dailyLevel] = /^#daily=(\d{8})-([a-z]+)$/.exec(location.hash) || [];
  if (DIFFS[dailyLevel]) { await openDaily(dailyLevel, +day); return; }
  const challengeMatch = /^#challenge=(.+)$/.exec(location.hash);
  if (challengeMatch) { await openChallenge(decodeURIComponent(challengeMatch[1])); return; }
  if (location.hash === '#ranked') { await openRanked(); return; }
  if (/^#ranked=new(&level=[1-3])?$/.test(location.hash)) { await startRanked(); return; }
  const wanted = (/^#practice=([a-z-]+)$/.exec(location.hash) || [])[1];
  const level = (/^#new=([a-z]+)$/.exec(location.hash) || [])[1];
  if (wanted || level) { try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ } }
  if (DIFFS[level]) { newGame(level); return; } // the home page has already warned about a saved game
  const saved = await openSaved();
  if (TYPE_LEVEL[wanted]) {
    const start = () => newGame(levelForType(wanted), { type: wanted });
    // Coming from a lesson: don't replace a game in progress without asking.
    if (saved && hasProgress()) ask(`Start a ${PRACTICE_NAMES[wanted]} practice puzzle? Your current game will be lost.`, 'Start practice', start);
    else if (!S.problem) start();
  } else if (!saved) {
    newGame('medium');
  }
})().catch((err) => {
  console.warn('The game could not start:', err);
  showProblem('engine', S.diff, S.day, S.ranked);
});

// The address keeps the day, so reloading the page returns to the same puzzle even after midnight.
async function openDaily(diff, day) {
  if (day > today()) { location.replace('../daily/daily.html'); return; }
  if (!await openSaved(diff, day)) await newGame(diff, { day });
}
