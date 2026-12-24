/* Game part 3 of 8: the current game's state, saving and opening it, and the player's moves. The rules themselves
   are in the engine. Needs game-engine.js, save-upgrade.js, new-puzzle.js and daily-dates.js. */
'use strict';

const $ = (s) => document.querySelector(s);
const SCORES = SAVE_KEYS.scores;
const MAX_MISTAKES = 3;
const PRACTICE_NAMES = {
  'naked-single': 'Naked single', 'hidden-single': 'Hidden single', 'pointing': 'Pointing pair or triple',
  'claiming': 'Claiming pair or triple', 'naked-pair': 'Naked pair', 'hidden-pair': 'Hidden pair',
  'naked-triple': 'Naked triple', 'hidden-triple': 'Hidden triple', 'x-wing': 'X-Wing',
  'xy-wing': 'XY-Wing', 'swordfish': 'Swordfish', 'forcing': 'Forcing chain',
};

const ICONS = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  erase: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

const zeros = () => new Array(81).fill(0);
// What the screen shows. The first group is a copy of the engine's game, refreshed by sync() after every move.
const fresh = (diff) => ({
  diff, day: 0, status: 'playing', unlimited: false, oneMistake: false, practice: '', missed: '', hardest: '', seconds: 0,
  startedAt: 0, lastMoveAt: 0, score: 0, mistakes: 0, hints: 3, undoCount: 0,
  puzzle: zeros(), solution: zeros(), values: zeros(), hinted: zeros(), revealed: zeros(), notes: zeros(),
  // Only the page knows about these.
  sel: -1, notesMode: false, lockedDigit: 0, paused: false, busy: true, entryId: '', rank: 0,
  challenge: null, // { code, targetSeconds } when playing a friend challenge
  movedAt: 0,  // when the player last did something, so the newest save wins when signed in
  tip: '',     // what the last hint was
  problem: '', // 'engine' if the game can't start, 'save' if the saved game can't be opened, 'challenge', or one of RANKED_PROBLEMS
  ranked: null, // { id, startedAt } in a ranked game (ranked-game.js). To the engine it is a daily, but `day` stays 0 here
});
let S = fresh('medium');

function sync() {
  Object.assign(S, engineView());
  if (S.ranked) S.day = 0;
  if (nonStop()) S.seconds = nonStopSeconds();
}
// In a daily puzzle or a ranked game the clock runs from start to finish, even while paused or closed.
const nonStop = () => S.day > 0 || !!S.ranked;
// Too many mistakes end a ranked game, but a daily can still be carried on.
const unfinished = () => S.status === 'playing' || (S.status === 'failed' && !S.ranked);
const clockRuns = () => nonStop() && !S.busy && unfinished();
const nonStopSeconds = () => Math.max(0, Math.floor(((unfinished() ? Date.now() : S.lastMoveAt) - S.startedAt) / 1000));

/* ---------- Saving ---------- */
// Dailies and ranked games have their own saves, so they never replace the game in progress.
const saveKey = (diff, day) => (day ? SAVE_KEYS.daily + diff : SAVE_KEYS.game);
const keyNow = () => (S.ranked ? SAVE_KEYS.ranked : saveKey(S.diff, S.day));

function save() { if (!S.busy) storeSet(keyNow(), saveRecord()); }
function saveRecord() {
  const { diff, day, status, seconds, mistakes, hints, practice, sel, notesMode, entryId, rank, movedAt, challenge } = S;
  // Everything but `state` is there so other pages can describe the game without starting the engine.
  const record = { state: engineSave(), diff, day, status, seconds, mistakes, hints, practice, sel, notesMode, entryId, rank, movedAt };
  if (challenge) record.challenge = challenge;
  return S.ranked ? { ...record, game: S.ranked } : record;
}

// Opens the saved game, or the given daily puzzle if it was started. Returns false if there is nothing to open.
async function openSaved(diff = '', day = 0) {
  const key = saveKey(diff, day);
  let saved = await storeGet(key), old = false;
  if (day && saved?.day !== day) return false; // an earlier day's puzzle
  if (!saved && !day) { saved = await storeGet(SAVE_KEYS.oldGame); old = true; }
  if (!saved) return false;
  await loadEngine();
  openRecord(saved, { old, diff, day });
  return true;
}
function openRecord(saved, { old = false, diff = '', day = 0, ranked = null } = {}) {
  try {
    engineOpen(old ? upgradeOldSave(saved) : bytesFromText(saved.state));
  } catch (err) {
    console.warn('The saved game could not be opened:', err);
    if (!old) storeSet((ranked ? SAVE_KEYS.ranked : saveKey(diff, day)) + '.unreadable', saved); // the next new game replaces the original
    showProblem('save', diff || 'medium', day, ranked);
    return;
  }
  const { sel, notesMode, entryId, rank, movedAt, challenge } = saved;
  S = Object.assign(fresh(saved.diff), {
    sel: Number.isInteger(sel) && sel >= 0 && sel < 81 ? sel : -1,
    notesMode: !!notesMode, entryId: entryId || '', rank: rank || 0, movedAt: movedAt || 0, busy: false, ranked,
    challenge: challenge && typeof challenge.code === 'string' ? challenge : null,
  });
  if (typeof syncFriendTarget === 'function') syncFriendTarget();
  sync();
  S.paused = !nonStop() && S.status === 'playing' && S.seconds > 0;
  render();
  save();
}

// Another computer's newer save has just arrived (background/cloud-sync.js), or its scores have.
onStoreChanged((changes) => {
  const saved = changes[keyNow()]?.newValue;
  // Ranked games stay on this computer, but the same one may be open in two tabs.
  const newer = S.ranked ? saved?.game?.id === S.ranked.id : saved?.fromCloud && saved.day === S.day;
  if (newer && !S.busy && saved.movedAt > S.movedAt) {
    closeAsk();
    openRecord(saved, { diff: S.diff, day: S.day, ranked: S.ranked });
    if (S.ranked && !S.busy && S.status !== 'playing') finishRanked();
  }
  if (changes[SAVE_KEYS.streak]) streak = changes[SAVE_KEYS.streak].newValue;
  if (changes[SAVE_KEYS.scores]) scores = cleanScores(changes[SAVE_KEYS.scores].newValue);
  if (changes[SAVE_KEYS.stats]) stats = cleanStats(changes[SAVE_KEYS.stats].newValue, scores);
});

function showProblem(problem, diff, day = 0, ranked = null) {
  S = Object.assign(fresh(diff), { day, problem, ranked });
  render();
}

/* ---------- Moves ---------- */
const active = () => S.status === 'playing' && !S.paused && !S.busy;
const locked = (i) => S.puzzle[i] !== 0 || (S.values[i] !== 0 && S.values[i] === S.solution[i]);

// Makes a move, then redraws and saves. `changes` are page details to update along with it.
function act(action, cell = -1, value = 0, changes = {}) {
  const before = total();
  const prevStatus = S.status;
  const prevMistakes = S.mistakes;
  const prevValues = action === 'enter' ? S.values.slice() : null;
  if (!engineAct(action, cell, value)) return;
  Object.assign(S, { tip: '', movedAt: Date.now() }, changes);
  sync();
  const houses = prevValues ? completedHousesMask(prevValues, S.values, S.solution) : 0;
  const digits = prevValues ? completedDigitsMask(prevValues, S.values, S.solution) : 0;
  if (S.lockedDigit && (digits & (1 << (S.lockedDigit - 1)))) S.lockedDigit = 0;
  if (total() > before) showGain(total() - before);
  if (S.status === 'won') S.rank = S.practice || nonStop() ? 0 : recordScore();
  if (S.status === 'won' && S.day) countStreak();
  if (S.status !== 'playing' && (S.ranked || S.status !== 'failed')) { S.sel = -1; S.lockedDigit = 0; } // nothing left to shade on a finished board
  render();
  if (houses) flashCompletedHouses(houses);
  if (S.status === 'won' && prevStatus !== 'won') playSound('win');
  else if (S.mistakes > prevMistakes) playSound('wrong');
  else if (houses) playSound('wave');
  else if (action === 'enter') playSound('pen');
  else if (action === 'note') playSound('note');
  else if (action === 'erase') playSound('erase');
  save();
  if (S.ranked && S.status !== 'playing') finishRanked(true);
}

function input(d, asNote) { if (active() && S.sel >= 0) act(asNote ? 'note' : 'enter', S.sel, d); }
function erase() { if (active() && S.sel >= 0) act('erase', S.sel); }
function undo() { if (active()) act('undo'); }
function keepPlaying() { if (!S.ranked) act('keep'); }
function giveUp() { if (S.status === 'playing' && !S.busy) act('giveUp', -1, 0, { paused: false }); }

// Fills in the selected cell. With none selected, fills in the easiest next one and says how to find it.
function hint() {
  if (!active() || S.hints <= 0 || S.ranked) return; // hints aren't allowed in ranked games
  const h = engineHint(S.sel);
  if (h) act('hint', S.sel, 0, { sel: h.cell, tip: hintText(h) });
}
const hintText = ({ cell, digit, technique, unit }) =>
  rulesText((p, cap) => rulesWasm._rules_hint_text(cell, digit, technique, unit, p, cap));

function toggleNotes() {
  if (S.busy) return;
  S.notesMode = !S.notesMode;
  render();
  save();
}

function pause(on) {
  if (S.busy || S.status !== 'playing') return;
  S.paused = on;
  render();
  save();
}

// type: the id of a technique to practise. day: a daily puzzle. Starting another game cancels the search.
async function newGame(diff, { type = '', day = 0 } = {}) {
  closeAsk();
  const waiting = S = Object.assign(fresh(diff), { day });
  render();
  try {
    await loadEngine();
    if (S !== waiting) return;
    const made = await requestPuzzle(diff, { type, day });
    if (!made) return; // another game was started meanwhile
    engineStart(made, { diff, day, type, missed: !made.hit });
  } catch (err) {
    if (S !== waiting) return;
    console.warn('The game could not start:', err);
    showProblem('engine', diff, day);
    return;
  }
  S = Object.assign(fresh(diff), { busy: false });
  sync();
  // Count the game as started for the statistics (practice games and dailies don't count, as with scores).
  if (!S.practice && !S.day) { addStart(stats, S.diff); storeSet(SAVE_KEYS.stats, stats); }
  render();
  save();
}

/* ---------- Confirm bar ---------- */
let pending = null;
function ask(msg, yes, fn) {
  pending = fn;
  $('#confirmMsg').textContent = msg;
  $('#confirmYes').textContent = yes;
  confirmEl.hidden = false;
  confirmEl.scrollIntoView({ block: 'nearest' }); // on narrow windows the bar sits below the board
  $('#confirmYes').focus({ preventScroll: true });
}
function closeAsk() { pending = null; confirmEl.hidden = true; }

// A game stopped at three mistakes can still be carried on, so it counts as progress too.
const hasProgress = () => (S.status === 'playing' || S.status === 'failed') && (S.undoCount > 0 || S.hints < 3);
function startNew(diff) {
  if (hasProgress()) ask(`Start a new ${DIFFS[diff].label} game? Your current progress will be lost.`, 'New game', () => newGame(diff));
  else newGame(diff);
}
