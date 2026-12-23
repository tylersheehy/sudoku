/* Daily puzzles page: today's puzzle for each level and how far you've got. The puzzles are played on the game page.
   Needs save-data.js, levels.js, scores.js (times) and daily-dates.js. Signing in is in shared/account-window.js and the
   leaderboard window in leaderboard.js. Load this file last. */
(() => {
'use strict';

const $ = (s) => document.querySelector(s);
const count = (n, word) => `${n} ${n === 1 ? word : word + 's'}`;
const unfinished = (g) => g.status === 'playing' || g.status === 'failed';

// What to say about today's puzzle, and the button's label.
function describeGame(g) {
  if (!g) return { text: 'Not started', button: 'Play' };
  if (unfinished(g)) return { text: 'In progress. The clock is running.', button: 'Continue' };
  if (g.status === 'gaveup') return { text: 'Solution revealed', button: 'View' };
  return { text: `Solved in ${fmt(g.seconds)} · ${count(g.mistakes, 'mistake')} · ${count(3 - g.hints, 'hint')}`, button: 'View', won: true };
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

// What became of a finished puzzle's time, for players who are signed in.
function leaderboardNote(result) {
  if (!result) return '';
  if (result.state === 'waiting') return 'Your time will go on the leaderboard once the server can be reached.';
  if (result.state === 'sent') return result.result.ranked ? '' : 'Not on the leaderboard, because you kept playing after three mistakes.';
  return result.reason === 'too fast' ? 'Not on the leaderboard: it was solved faster than the server accepts.'
    : 'The server could not accept this time for the leaderboard.';
}

function row(diff, day, saved, signedIn, result) {
  const { label } = DIFFS[diff];
  const now = describeGame(saved?.day === day ? saved : null);
  const li = element('li', 'daily');
  li.dataset.level = diff;
  const link = element('a', now.button === 'View' ? 'btn' : 'btn primary', now.button);
  link.href = dailyLink(diff, day);
  link.setAttribute('aria-label', `${now.button} ${label}`);
  li.append(element('h2', '', label), element('p', now.won ? 'won' : '', now.text), link);
  if (signedIn) {
    const board = element('button', 'board-btn', 'Leaderboard');
    board.type = 'button';
    board.dataset.board = diff;
    board.setAttribute('aria-haspopup', 'dialog');
    board.setAttribute('aria-label', `${label} leaderboard`);
    li.append(board);
    const note = leaderboardNote(result);
    if (note) li.append(element('p', 'note', note));
  }
  // Only one puzzle per level is kept, so say so before an unfinished one is replaced.
  if (saved && saved.day < day && unfinished(saved)) {
    const p = element('p', 'unfinished', `Your puzzle from ${dayName(saved.day)} isn't finished. Starting today's replaces it. `);
    const back = element('a', '', 'Finish it');
    back.href = dailyLink(diff, saved.day);
    back.setAttribute('aria-label', `Finish it: ${label}, ${dayName(saved.day)}`);
    p.append(back);
    li.append(p);
  }
  return li;
}

let shownDay = 0;
async function refresh() {
  const day = today();
  const [account, results, ...saves] = await Promise.all(
    [SAVE_KEYS.account, SAVE_KEYS.results, ...LEVEL_IDS.map((k) => SAVE_KEYS.daily + k)].map(storeGet));
  shownDay = day;
  $('#dayTitle').textContent = dayName(day, { weekday: 'long', month: 'long', day: 'numeric' });
  const focused = document.activeElement;
  const level = focused.closest('.daily')?.dataset.level;
  const list = $('#dailies');
  const rows = LEVEL_IDS.map((k, i) => row(k, day, saves[i], !!account?.token, results?.[`${day}-${i}`]));
  // A result or session refresh can arrive while the leaderboard is open.
  for (const item of rows) {
    const board = item.querySelector('.board-btn');
    const existing = list.querySelector(`[data-board="${item.dataset.level}"]`);
    if (board && existing) board.replaceWith(existing);
  }
  list.replaceChildren(...rows);
  if (level) {
    const item = list.querySelector(`[data-level="${level}"]`);
    const selector = focused.matches('button') ? 'button' : focused.matches('.btn') ? '.btn' : '.unfinished a';
    (item.querySelector(selector) || item.querySelector('.btn')).focus();
  }
  showCountdown();
}
function showCountdown() {
  const minutes = Math.ceil(msToNextDay() / 60000), h = Math.floor(minutes / 60), m = minutes % 60;
  $('#nextIn').textContent = `New puzzles in ${h ? h + ' h ' : ''}${m} min.`;
}

refresh();
setInterval(() => { if (today() === shownDay) showCountdown(); else refresh(); }, 10000);
// Coming back to this tab after playing: show the latest results.
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
// Signing in or out, a result reaching the server, or a game arriving from another computer.
chrome.storage?.onChanged.addListener((changes) => {
  if (Object.keys(changes).some((k) => k === SAVE_KEYS.account || k === SAVE_KEYS.results || k.startsWith(SAVE_KEYS.daily))) refresh();
});
})();
