/* Game part 7 of 8: ranked games. The server picks the puzzle, starts the clock and works out the points; the
   background script does the talking. This file starts and reopens the game and shows what it earned.
   Needs game-rules.js, game-screen.js, cloud.js and ranks.js. */
'use strict';

const RANKED_LIMIT = 86400000; // a ranked game not finished within a day is a loss
const NOT_YET = { id: 0, startedAt: 0 }; // stands in for the game until the server has sent it
const shell = $('#shell'), resultEl = $('#result'), resultTitle = $('#resultTitle'), resultText = $('#resultText');
const resultDetails = $('#resultDetails'), againBtn = $('#againBtn');
let rankedPlayer = null; // the player's rank when the game started: { points, target_ms, ... }
let shownResult = '';    // which result is on the card, so its bar fills only once

/* ---------- Starting and reopening ---------- */
const RANKED_PROBLEMS = {
  signedOut: { title: 'Sign in to play ranked', text: 'Your rank is kept with your account. Other games don\u2019t need one.', link: ['Sign in on the home page', '../home/home.html'] },
  offline: { title: 'No connection', text: 'Ranked games come from the server, and it could not be reached. Other games work offline.', again: 'Try again' },
  busyServer: { title: 'The server is busy', text: 'Wait a moment, then try again.', again: 'Try again' },
  oldServer: { title: 'Ranked is not ready yet', text: 'The server is still being updated. Please come back later.', again: 'Try again' },
  noStart: { title: 'The game could not start', text: 'Something went wrong. Your rank has not changed.', again: 'Try again' },
  late: { title: 'Out of time', text: 'A ranked game has to be finished within a day, so this one counts as a loss.', again: 'Play again' },
};
function problemFor({ status }) {
  if (status === 401) return 'signedOut';
  if (status === 404) return 'oldServer';
  if (status === 0) return 'offline';
  return status === 408 || status === 429 || status >= 500 ? 'busyServer' : 'noStart';
}
function renderRankedProblem({ title, text, again, link = ['Ranks', '../ranked/ranked.html'] }) {
  veilTitle.textContent = title;
  veilText.textContent = text;
  const a = document.createElement('a');
  a.className = again ? 'btn' : 'btn primary';
  [a.textContent, a.href] = link;
  veilActions.replaceChildren(a);
  if (again) veilActions.insertAdjacentHTML('afterbegin', `<button type="button" class="btn primary" data-act="ranked">${again}</button>`);
}

// Starts the next ranked game, or carries on with the one under way: the server never hands out two at once.
async function startRanked() {
  closeAsk();
  // The address keeps a new player's choice of level until the game is here, so reloading or trying again uses it too.
  const level = Number(/^#ranked=new&level=([1-3])$/.exec(location.hash)?.[1] || 0);
  if (!level) setAddress('#ranked=new');
  const waiting = S = Object.assign(fresh('medium'), { ranked: NOT_YET });
  render();
  let step = 'engine';
  try {
    await loadEngine(); // first, because the clock starts as soon as the server is asked
    step = 'server';
    const made = await askCloud('rankedStart', { level }).catch((err) => err);
    const saved = await storeGet(SAVE_KEYS.ranked);
    if (S !== waiting) return;
    const playing = saved?.status === 'playing' && !isLate(saved.game);
    if (made instanceof Error) {
      if (made.status === 0 && playing) await openRanked(); // offline, but the game under way is here
      else showProblem(problemFor(made), 'medium', 0, NOT_YET);
      return;
    }
    rankedPlayer = made.player;
    if (playing && saved.game.id === made.id) openRecord(saved, { diff: saved.diff, ranked: saved.game });
    if (S === waiting || S.problem) { // no saved moves, or they were damaged
      const { id, startedAt, diff, oneMistake } = made;
      step = 'engine';
      engineStart(made, { diff, day: dayNumber(new Date(startedAt)), startedAt, oneMistake });
      S = Object.assign(fresh(diff), { busy: false, ranked: { id, startedAt } });
      sync();
      render();
      save();
    }
    setAddress('#ranked');
  } catch (err) {
    if (S !== waiting) return;
    console.warn('The ranked game could not start:', err);
    showProblem(step === 'engine' ? 'engine' : 'noStart', 'medium', 0, NOT_YET);
  }
}

// After a reload, or when offline: the ranked game saved on this computer.
async function openRanked() {
  const [saved, player] = await Promise.all([storeGet(SAVE_KEYS.ranked), storeGet(SAVE_KEYS.rank)]);
  if (!saved?.game) { location.replace('../ranked/ranked.html'); return; }
  rankedPlayer = player;
  if (saved.status === 'playing' && isLate(saved.game)) { showProblem('late', saved.diff, 0, saved.game); return; }
  await loadEngine();
  openRecord(saved, { diff: saved.diff, ranked: saved.game });
  setAddress('#ranked');
  if (!S.busy && S.status !== 'playing') await finishRanked();
}
const isLate = (game) => Date.now() - game.startedAt > RANKED_LIMIT;
function closeLateRanked() {
  if (!S.ranked || !isLate(S.ranked)) return;
  closeAsk();
  showProblem('late', S.diff, 0, S.ranked);
}
function setAddress(hash) { try { history.replaceState(null, '', hash); } catch (e) { /* ignore */ } }

/* ---------- While playing ---------- */
// Called by render(). ptag is the line above the board: "Ranked: Gold II · Hard", or "Placement: ..." while being placed.
function renderRanked(ptag) {
  const over = !!S.ranked && !S.busy && S.status !== 'playing';
  shell.classList.toggle('ranked', !!S.ranked);
  shell.classList.toggle('over', over);
  resultEl.hidden = !over;
  if (!over) {
    shownResult = '';
    $('#resultSay').textContent = '';
    const shareBtn = $('#shareRankedBtn');
    if (shareBtn) shareBtn.hidden = true;
    const shareStatus = $('#rankedShareStatus');
    if (shareStatus) { shareStatus.textContent = ''; shareStatus.classList.remove('show', 'error'); }
  }
  ptag.classList.toggle('ranked-line', !!S.ranked);
  if (!S.ranked) return;
  ptag.hidden = S.busy;
  const line = document.createElement('span');
  const placement = !over && rankedPlayer?.placement;
  line.append(placement ? `Placement, ${placementProgress(placement)}: ` : 'Ranked: ');
  if (rankedPlayer) line.append(rankBadge(rankedPlayer.points), ' · ');
  line.append(DIFFS[S.diff].label);
  ptag.replaceChildren(line);
  if (over) return;
  const facts = [];
  if (rankedPlayer?.target_ms) facts.push(`Full speed bonus: under ${fmt(Math.floor(rankedPlayer.target_ms / 2000))}`);
  if (S.oneMistake) facts.push('One wrong digit ends the game');
  for (const fact of facts) {
    const el = document.createElement('span');
    el.className = 'fact';
    el.textContent = fact;
    ptag.append(el);
  }
}

/* ---------- The result ---------- */
// Called when the game ends (justNow), and again when a finished game is reopened.
async function finishRanked(justNow = false) {
  const game = S.ranked, record = saveRecord();
  const here = () => S.ranked?.id === game.id && !S.busy && S.status !== 'playing';
  closeAsk();
  const known = justNow ? null : await storeGet(SAVE_KEYS.rankedResult);
  if (!here()) return;
  if (known?.id === game.id && known.state === 'sent') { showResult(known, false); return; }
  showResult({ id: game.id, state: 'sending' });
  if (justNow) {
    resultTitle.focus({ preventScroll: true }); // the buttons used until now are gone
    resultEl.scrollIntoView({ block: 'nearest' }); // on narrow windows the card sits below the board
  }
  let answer = null;
  try {
    await storeSetAsync(SAVE_KEYS.ranked, record); // the background script reads it from here
    answer = await askCloud('rankedFinish');
  } catch (err) {
    console.warn('The ranked game was not sent:', err);
  }
  const { token } = await storeGet(SAVE_KEYS.account) || {};
  if (!here() || shownResult === 'sent') return; // the listener below was quicker
  showResult(answer?.id === game.id ? answer : { id: game.id, state: 'waiting' }, true, !token);
}
// The background script may also send the game by itself, for example once the connection is back.
onStoreChanged((changes) => {
  const answer = changes[SAVE_KEYS.rankedResult]?.newValue;
  if (answer?.state === 'sent' && answer.id === S.ranked?.id && !resultEl.hidden) showResult(answer);
});

const RESULT_NOTES = {
  sending: 'Adding up your points\u2026',
  waiting: 'This game will be counted once the server can be reached. You can close this page.',
  signedOut: 'This game will be counted once you sign in again.',
  refused: 'The server could not count this game, so your rank has not changed.',
};
// answer: { state: 'sending' | 'waiting' | 'sent' | 'refused', result }. The bar fills only if `animate`.
function showResult({ state, result }, animate = true, signedOut = false) {
  const kind = state === 'waiting' && signedOut ? 'signedOut' : state;
  if (shownResult === kind) return;
  shownResult = kind;
  againBtn.hidden = kind === 'signedOut';
  $('#signInLink').hidden = kind !== 'signedOut';
  const shareBtn = $('#shareRankedBtn');
  if (shareBtn) shareBtn.hidden = kind !== 'sent' || !result;
  againBtn.dataset.act = kind === 'waiting' ? 'send' : 'again';
  againBtn.textContent = kind === 'waiting' ? 'Try again' : 'Play again';
  const won = result ? result.won : S.status === 'won';
  resultEl.classList.toggle('lost', !won);
  resultTitle.textContent = won ? 'You won' : 'Not this time';
  if (kind !== 'sent' || !result) {
    resultText.textContent = won ? `${DIFFS[S.diff].label}, solved in ${fmt(S.seconds)}` : lossText(S.status === 'gaveup' ? 'gave up' : 'mistakes');
    $('#resultBadge').replaceChildren();
    const note = line('p', 'result-note', RESULT_NOTES[kind] || RESULT_NOTES.refused);
    resultDetails.replaceChildren(note);
    if (kind !== 'sending') $('#resultSay').textContent = note.textContent;
    return;
  }
  showPoints(result, animate);
}
const lossText = (reason) => ({
  'gave up': 'You gave up. The solution is on the board.',
  'out of time': 'The game was not finished within a day.',
}[reason] || (S.oneMistake ? 'A wrong digit ended the game.' : 'Three mistakes ended the game.'));

function line(tag, className, ...content) {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...content);
  return el;
}
function showPoints(r, animate) {
  const was = rankOf(r.before), now = rankOf(r.player.points);
  const up = r.change > 0 && now.name !== was.name, down = r.change < 0 && now.name !== was.name;
  resultText.textContent = r.won ? `${DIFFS[LEVEL_IDS[r.difficulty]].label}, solved in ${fmt(Math.floor(r.elapsed_ms / 1000))}` : lossText(r.reason);
  $('#resultBadge').replaceChildren(rankEmblem(now.rank, now.tier));
  resultDetails.dataset.rank = RANKS[now.rank].toLowerCase(); // colours the bar
  const amount = Math.abs(r.change), points = `${amount} ${amount === 1 ? 'point' : 'points'}`;
  const change = r.change > 0 ? '+' + points : r.change < 0 ? '\u2212' + points : r.won ? points : 'No points lost';
  const placed = r.placement && !r.player.placement; // that was the last game of the placement
  const news = placed ? `Placed in ${now.name}` : up ? `Promoted to ${now.name}` : down ? `You are now in ${now.name}` : '';
  const parts = [line('p', 'result-change', change)];
  if (news) parts.push(line('p', up || (placed && r.won) ? 'result-news up' : 'result-news', news));
  if (r.won) parts.push(breakdown(r));
  const { bar, fill } = rankBar(up ? 0 : was.into, now);
  parts.push(bar);
  const left = r.player.placements_left;
  if (r.placement && r.player.points === PLACEMENT_TOP) parts.push(line('p', 'result-note', 'Emerald III is the highest rank a placement can reach.'));
  if (r.player.placement) parts.push(line('p', 'result-note', `Placement: ${placementProgress(r.player.placement, true)}. ${placementStakes(r.player)}`));
  else if (left > 0) parts.push(line('p', 'result-note', `First 5 games: wins count double and losses cost nothing. ${left} to go.`));
  resultDetails.replaceChildren(...parts);
  fill(animate && r.won);
  $('#resultSay').textContent = `${change}. ${news || 'Your rank: ' + now.name}.`;
}
function breakdown(r) {
  const list = line('dl', 'result-parts');
  const add = (name, value) => { const row = document.createElement('div'); row.append(line('dt', '', name), line('dd', '', value)); list.append(row); };
  add('Win', '+' + (S.oneMistake ? r.win + r.clean : r.win)); // with one mistake allowed, every win is a clean one
  add('Speed', '+' + r.speed);
  if (r.clean && !S.oneMistake) add('No mistakes', '+' + r.clean);
  if (r.streak) add(`${r.player.streak} wins in a row`, '+' + r.streak);
  if (r.doubled) add(r.placement ? 'Doubled in placement' : 'Doubled, first 5 games', '\u00d72');
  return list;
}
// The way to the next division. fill(true) moves the bar from where it was; ranked-game.css skips that for people
// who prefer less motion.
function rankBar(from, { name, next, into }) {
  const progress = line('progress', '');
  progress.id = 'rankProgress';
  progress.max = 100;
  const label = document.createElement('label');
  label.htmlFor = progress.id;
  label.append(line('b', '', name), next ? `${100 - into} to ${next}` : 'The highest rank');
  const fill = (animate) => {
    if (animate) {
      progress.value = from;
      progress.getBoundingClientRect(); // so the browser sees the starting width
      progress.classList.add('filling');
    }
    progress.value = into;
  };
  return { bar: line('div', 'result-bar', label, progress), fill };
}
againBtn.addEventListener('click', () => {
  if (againBtn.dataset.act === 'send') finishRanked(); else startRanked();
});
