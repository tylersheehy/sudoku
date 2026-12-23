/* Game part 7 of 7: mouse and keyboard controls, the clock, and starting up. Load this file last. */
'use strict';

/* ---------- Events ---------- */
boardEl.addEventListener('click', (e) => {
  const c = e.target.closest('[data-i]');
  if (!c || S.busy) return;
  S.sel = +c.dataset.i;
  render();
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
// Mac keyboards label Backspace as "delete", so match the tooltip to the user's keyboard.
if (/mac/i.test(navigator.userAgentData?.platform ?? navigator.platform)) {
  $('[data-tool="erase"]').title = 'Erase (Delete)';
}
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
  if (S.status === 'playing' && !S.busy) ask('Reveal the solution? This ends the current game.', 'Give up', giveUp);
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
  else if (b.dataset.act === 'update') chrome.tabs.create({ url: 'chrome://extensions' });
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
    else if (S.sel >= 0) { S.sel = -1; render(); }
    return;
  }
  if (S.busy) return;
  if (S.paused) { if (k === 'p' || k === 'P') pause(false); return; }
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
  switch (k.toLowerCase()) {
    case 'backspace': case 'delete': case 'e': e.preventDefault(); erase(); break;
    case 'n': toggleNotes(); break;
    case 'h': hint(); break;
    case 'z': case 'u': undo(); break;
    case 'p': pause(true); break;
    default: break;
  }
});

// Stop the clock when the tab is hidden, except in a daily puzzle, where it always runs.
document.addEventListener('visibilitychange', () => { if (document.hidden && active() && !S.day) pause(true); });

setInterval(() => {
  if (clockRuns()) { S.seconds = dailySeconds(); renderTime(); return; }
  if (S.day || !active() || !engineAct('tick', -1, 1)) return;
  S.seconds++;
  renderTime();
  if (S.seconds % 5 === 0) save();
}, 1000);

/* ---------- Boot ---------- */
// Opened from a lesson with #practice=<technique>, from the home page with #new=<level>,
// or from the daily puzzles page with #daily=<day>-<level>.
(async () => {
  await loadScores();
  const [, day, dailyLevel] = /^#daily=(\d{8})-([a-z]+)$/.exec(location.hash) || [];
  if (DIFFS[dailyLevel]) { await openDaily(dailyLevel, +day); return; }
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
  showProblem('engine', S.diff, S.day);
});

// The address keeps the day, so reloading the page returns to the same puzzle even after midnight.
async function openDaily(diff, day) {
  if (day > today()) { location.replace('../daily/daily.html'); return; }
  if (!await openSaved(diff, day)) await newGame(diff, { day });
}
