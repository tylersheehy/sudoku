/* Game part 5 of 8: builds the board and number pad, and redraws the screen from the game state. Needs game-rules.js. */
'use strict';

/* ---------- DOM ---------- */
const boardEl = $('#board');
const cells = [];
for (let i = 0; i < 81; i++) {
  const el = document.createElement('div');
  el.dataset.i = i;
  el.setAttribute('role', 'gridcell');
  const v = document.createElement('span'); v.className = 'v';
  const n = document.createElement('span'); n.className = 'n';
  const ns = [];
  for (let d = 1; d <= 9; d++) { const s = document.createElement('i'); s.textContent = d; n.appendChild(s); ns.push(s); }
  el.append(v, n);
  boardEl.appendChild(el);
  const base = 'c' + (COL[i] % 3 === 2 && COL[i] < 8 ? ' br' : '') + (ROW[i] % 3 === 2 && ROW[i] < 8 ? ' bb' : '');
  cells.push({ el, v, ns, base, cls: '', vt: '', nk: '' });
}
document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon); });

const padEl = $('#pad');
const padBtns = [];
for (let d = 1; d <= 9; d++) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'num'; b.dataset.d = d;
  b.setAttribute('aria-label', 'Enter ' + d);
  b.innerHTML = `<b>${d}</b>`;
  padEl.appendChild(b);
  padBtns.push(b);
}

const veil = $('#veil'), veilTitle = $('#veilTitle'), veilText = $('#veilText'), veilActions = $('#veilActions');
const banner = $('#banner'), confirmEl = $('#confirm');
const pauseBtn = $('#pauseBtn');
const undoBtn = document.querySelector('[data-tool="undo"]');
const eraseBtn = document.querySelector('[data-tool="erase"]');
const notesBtn = $('#notesBtn'), hintBtn = $('#hintBtn');

/* ---------- Render ---------- */
let veilKind = '';

// Shows the player's own shortcuts in the button titles and the keyboard help.
// Mac keyboards label Backspace as "delete", so match the title to the player's keyboard.
const BACKSPACE = /mac/i.test(navigator.userAgentData?.platform ?? navigator.platform) ? 'Delete' : 'Backspace';
const keyName = (action) => preferences.keys[action].toUpperCase();
function renderKeys() {
  document.querySelectorAll('[data-key]').forEach((el) => { el.textContent = keyName(el.dataset.key); });
  undoBtn.title = `Undo (${keyName('undo')})`;
  eraseBtn.title = `Erase (${keyName('erase')} or ${BACKSPACE})`;
  notesBtn.title = `Notes (${keyName('notes')})`;
  hintBtn.title = `Hint (${keyName('hint')})`;
}
document.addEventListener('preferenceschange', () => {
  renderKeys();
  if (!S.busy) render();
});

function render() {
  const sel = S.sel, sv = sel >= 0 ? S.values[sel] : 0;
  boardEl.classList.toggle('hide', S.paused || S.busy);

  for (let i = 0; i < 81; i++) {
    const c = cells[i], v = S.values[i], given = S.puzzle[i] !== 0;
    let cls = c.base;
    if (given) cls += ' given';
    if (sel >= 0) {
      if (i === sel) cls += ' sel';
      else if (preferences.highlightLines && (ROW[i] === ROW[sel] || COL[i] === COL[sel] || BOX[i] === BOX[sel])) cls += ' peer';
    }
    if (preferences.highlightSame && sv && v === sv && i !== sel) cls += ' same';
    if (v && !given && v !== S.solution[i]) cls += ' wrong';
    if (v && !given && S.hinted[i]) cls += ' hint';
    if (v && S.revealed[i]) cls += ' rev';
    if (c.cls !== cls) { c.el.className = cls; c.cls = cls; }

    const t = v ? String(v) : '';
    if (c.vt !== t) { c.v.textContent = t; c.vt = t; }

    const nb = v ? 0 : S.notes[i];
    const nk = nb + ':' + (nb ? sv : 0);
    if (c.nk !== nk) {
      for (let d = 1; d <= 9; d++) {
        const on = (nb >> (d - 1)) & 1;
        c.ns[d - 1].className = on ? (d === sv ? 'on hl' : 'on') : '';
      }
      c.nk = nk;
    }
    c.el.setAttribute('aria-selected', i === sel ? 'true' : 'false');
    c.el.setAttribute('aria-label', `Row ${ROW[i] + 1}, column ${COL[i] + 1}, ${v ? v : 'empty'}`);
  }

  // Header and status
  document.querySelectorAll('#seg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.d === S.diff)));
  $('#mist').textContent = S.unlimited ? String(S.mistakes) : `${S.mistakes} / ${S.oneMistake ? 1 : MAX_MISTAKES}`;
  $('#score').textContent = total().toLocaleString();
  $('#mult').textContent = '×' + DIFFS[S.diff].mult;
  $('#scoreStat').hidden = !!S.practice;
  // A daily puzzle can't be swapped for another game from here. Ranked games hide more (ranked-game.css).
  $('#seg').hidden = $('#newBtn').hidden = S.day > 0;
  const tag = $('#practiceTag');
  const missed = PRACTICE_NAMES[S.missed] ? S.missed : '';
  tag.hidden = !S.practice && !missed && !nonStop() && !S.challenge;
  renderRanked(tag);
  if (S.day) tag.innerHTML = `<a href="../daily/daily.html">Daily puzzle</a>: <b>${DIFFS[S.diff].label}</b>, ${dayName(S.day)}.`;
  else if (S.challenge) tag.innerHTML = `Friend challenge: <b>${DIFFS[S.diff].label}</b>${S.challenge.targetSeconds > 0 ? ` · Time to beat: <b>${fmt(S.challenge.targetSeconds)}</b>` : ''}.`;
  else if (S.practice) tag.innerHTML = `Practice: <b>${PRACTICE_NAMES[S.practice]}</b>. This puzzle needs it. <a href="../learn/learn.html#${S.practice}">Back to the lesson</a>`;
  else if (missed) tag.innerHTML = `No puzzle that needs <b>${PRACTICE_NAMES[missed]}</b> turned up in time, so this is a regular ${DIFFS[S.diff].label} game. <a href="../learn/learn.html#${missed}">Back to the lesson</a>`;
  $('#hardest').textContent = S.busy || !S.hardest ? '–' : S.hardest;
  $('#timeStat').hidden = !preferences.showClock && unfinished(); // the final time is always shown
  renderTime();
  pauseBtn.innerHTML = icon(S.paused ? 'play' : 'pause');
  pauseBtn.title = `${S.paused ? 'Resume' : 'Pause'} (${keyName('pause')})`;
  pauseBtn.setAttribute('aria-label', pauseBtn.title);
  pauseBtn.disabled = S.busy || S.status !== 'playing';

  // Tools
  const act = active();
  undoBtn.disabled = !act || !S.undoCount;
  eraseBtn.disabled = !act || S.sel < 0 || locked(S.sel) || (!S.values[S.sel] && !S.notes[S.sel]);
  notesBtn.setAttribute('aria-pressed', String(S.notesMode));
  $('#notesBadge').textContent = S.notesMode ? 'On' : 'Off';
  notesBtn.disabled = S.busy;
  hintBtn.disabled = !act || S.hints <= 0;
  $('#hintBadge').textContent = String(S.hints);
  $('#giveBtn').disabled = S.status !== 'playing' || S.busy;

  // Number pad: a digit's button disappears once all nine are placed
  const placed = new Array(10).fill(0);
  for (let i = 0; i < 81; i++) if (S.values[i] && S.values[i] === S.solution[i]) placed[S.values[i]]++;
  padBtns.forEach((b, k) => {
    const left = 9 - placed[k + 1];
    const isLocked = S.lockedDigit === k + 1 && act && left > 0;
    b.disabled = !act || left <= 0;
    b.classList.toggle('done', left <= 0);
    b.classList.toggle('locked', isLocked);
    b.dataset.left = left > 0 && left < 9 ? String(left) : '';
    b.setAttribute('aria-pressed', String(isLocked));
  });

  // A finished game needs neither the tools nor the number pad. If one of them was in use, go to the result instead.
  const finished = !S.ranked && !S.busy && (S.status === 'won' || S.status === 'gaveup');
  const wasInUse = finished && !!document.activeElement?.closest('#tools, #pad');
  shell.classList.toggle('finished', finished);

  // Result banner
  banner.classList.toggle('tip', S.status === 'playing');
  if (S.ranked) {
    banner.hidden = true; // the result card says it all
  } else if (S.status === 'won') {
    const streakDays = isDailyPuzzle() ? streakNow(streak) : 0;
    banner.innerHTML = S.practice
      ? rulesText((p, cap) => rulesWasm._rules_practice_solved_text(S.seconds | 0, S.mistakes | 0, 1, p, cap))
      : rulesText((p, cap) => rulesWasm._rules_solved_text(LEVEL_IDS.indexOf(S.diff), S.score | 0, S.seconds | 0,
        S.mistakes | 0, S.hints | 0, S.day | 0, S.rank | 0, streakDays | 0, 1, p, cap));
    banner.hidden = false;
  } else if (S.status === 'gaveup') {
    banner.textContent = 'Solution revealed. Cells you did not fill are shown in grey. This round is not added to your high scores.';
    banner.hidden = false;
  } else if (S.tip) {
    banner.textContent = S.tip;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }

  if (wasInUse) banner.focus({ preventScroll: true });

  renderShareBar();
  renderVeil();
}

function renderTime() { $('#time').textContent = fmt(S.seconds); }

function renderVeil() {
  const kind = S.problem ? S.problem : S.busy ? 'busy' : S.paused ? 'pause' : S.status === 'failed' && !S.ranked ? 'failed' : '';
  // The "setting up" message names the level, so redraw it if the level changes mid-search.
  const key = kind === 'busy' ? 'busy:' + (S.ranked ? 'ranked' : S.diff) : kind;
  if (key === veilKind) return;
  veilKind = key;
  if (!kind) { veil.hidden = true; return; }
  veil.hidden = false;
  const btn = (act, label, primary) => `<button type="button" class="btn${primary ? ' primary' : ''}" data-act="${act}">${label}</button>`;
  const csp = typeof chrome !== 'undefined' ? chrome?.runtime?.getManifest?.()?.content_security_policy?.extension_pages : null;
  if (RANKED_PROBLEMS[kind]) {
    renderRankedProblem(RANKED_PROBLEMS[kind]);
  } else if (kind === 'busy') {
    veilTitle.textContent = 'Setting up';
    veilText.textContent = S.ranked ? 'Finding a puzzle for your rank.' : S.day ? `Opening the ${DIFFS[S.diff].label} puzzle for ${dayName(S.day)}.` : `Finding a ${DIFFS[S.diff].label} puzzle. Harder levels can take a few seconds.`;
    veilActions.innerHTML = '';
  } else if (kind === 'pause') {
    veilTitle.textContent = 'Paused';
    veilText.textContent = nonStop() ? `The board is hidden. The clock keeps running in a ${S.ranked ? 'ranked game' : 'daily puzzle'}.` : 'The board is hidden and the clock is stopped.';
    veilActions.innerHTML = btn('resume', 'Resume', true);
  } else if (kind === 'engine' && csp !== null && csp !== undefined && !/wasm-unsafe-eval/.test(csp)) {
    // The files are new, but Chrome still has the settings of a version from before the engine.
    veilTitle.textContent = 'One more step to update';
    veilText.textContent = 'Your saved game is safe. Chrome is still using the old version\u2019s settings. On the extensions page, click the round arrow on Sudoku for Fun. Don\u2019t remove it, as that deletes your saves.';
    veilActions.innerHTML = btn('update', 'Open the extensions page', true);
  } else if (kind === 'engine') {
    veilTitle.textContent = 'The game could not start';
    veilText.textContent = 'Your saved game is safe. Reload the page to try again. If that does not help, restart Chrome.';
    veilActions.innerHTML = btn('reload', 'Reload', true);
  } else if (kind === 'challenge') {
    veilTitle.textContent = 'Challenge link not valid';
    veilText.textContent = 'This friend challenge code could not be verified. Start a new puzzle instead.';
    veilActions.innerHTML = btn('new', 'New game', true);
  } else if (kind === 'save') {
    veilTitle.textContent = 'Saved game not opened';
    veilText.textContent = 'Your saved game could not be read. A copy has been kept, and you can start a new puzzle.';
    veilActions.innerHTML = btn('new', nonStop() ? 'Start this puzzle again' : 'New game', true);
  } else {
    veilTitle.textContent = 'Three mistakes';
    veilText.textContent = S.day ? 'Keep playing without a limit. The clock is still running.' : 'Keep playing without a limit, or start a new puzzle.';
    veilActions.innerHTML = btn('keep', 'Keep playing', true) + (S.day ? '' : btn('new', 'New game', false));
  }
  const first = veilActions.querySelector('button, a');
  if (first) first.focus({ preventScroll: true });
}
