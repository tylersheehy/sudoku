/* Daily puzzle page: today's puzzle and how far you've got, your streak and the week's levels. The puzzle is played
   on the game page. Needs save-data.js, levels.js, scores.js (times) and daily-dates.js. Signing in is in
   shared/account-window.js and today's leaderboard in leaderboard.js. Load this file last. */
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

let todayShare = null;

function showToday(day, level, saved, note, streak) {
  const match = saved?.day === day ? saved : null;
  const now = describeGame(match), play = $('#play');
  $('#today').dataset.level = level;
  $('#dayTitle').textContent = dayName(day, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#level').textContent = DIFFS[level].label;
  $('#state').textContent = now.text;
  $('#state').classList.toggle('won', !!now.won);
  play.textContent = now.button;
  play.href = dailyLink(level, day);
  play.classList.toggle('primary', now.button !== 'View');
  play.setAttribute('aria-label', `${now.button} today's puzzle`);
  $('#note').textContent = note;
  $('#note').hidden = !note;
  todayShare = match?.status === 'won' && match.state ? {
    day, level: LEVEL_IDS.indexOf(level), seconds: match.seconds, mistakes: match.mistakes,
    hintsUsed: 3 - match.hints, streak: streakNow(streak, day), state: match.state,
  } : null;
  $('#shareDailyBtn').hidden = !todayShare;
}

$('#shareDailyBtn').addEventListener('click', () => {
  if (!todayShare || !rulesWasm) return;
  try {
    const bytes = Uint8Array.from(atob(todayShare.state), (c) => c.charCodeAt(0));
    if (bytes.length < 385 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'SDKU') return;
    const clues = unpackSaveBits(bytes, 52, 4);
    const hinted = unpackSaveBits(bytes, 267, 1);
    const card = dailyShareCard({
      day: todayShare.day, level: todayShare.level, seconds: todayShare.seconds,
      mistakes: todayShare.mistakes, hintsUsed: todayShare.hintsUsed, streak: todayShare.streak,
      clues, hinted,
    });
    copyTextWithFeedback(card, $('#shareDailyBtn'), $('#shareDailyNote'), 'Daily result copied.');
  } catch (err) {
    console.warn('Could not build share card:', err);
  }
});

function showStreak(day, streak) {
  const days = streakNow(streak, day);
  $('#streakCount').textContent = days;
  $('#streakWord').textContent = days === 1 ? 'day in a row' : 'days in a row';
  $('#streakNext').textContent = streak?.day === day ? `Come back tomorrow to make it ${days + 1}.`
    : days ? `Solve today's puzzle to make it ${days + 1}.` : "Solve today's puzzle to start a streak.";
  $('#streakBest').textContent = `Best: ${count(streak?.best || 0, 'day')}`;
  $('#streakBest').hidden = !streak?.best;
}

// Puzzles started earlier: from another day, or another level of today's made by an older version.
// One puzzle per level is kept, so today's only replaces one of the same level.
function showUnfinished(day, level, saves) {
  const list = $('#unfinished');
  const items = LEVEL_IDS.map((diff, i) => ({ diff, g: saves[i] })).filter(({ diff, g }) =>
    g && unfinished(g) && (g.day < day || (g.day === day && diff !== level))).map(({ diff, g }) => {
    const { label } = DIFFS[diff], when = g.day === day ? 'today' : dayName(g.day);
    const li = element('li', 'unfinished', `Your ${label} puzzle from ${when} isn't finished. ${diff === level ? "Starting today's replaces it. " : ''}`);
    const back = element('a', '', 'Finish it');
    back.href = dailyLink(diff, g.day);
    back.setAttribute('aria-label', `Finish it: ${label}, ${when}`);
    li.append(back);
    return li;
  });
  // Left alone when nothing changed, so a focused link keeps the focus.
  if (list.childElementCount === items.length && items.every((li, i) => li.isEqualNode(list.children[i]))) return;
  list.replaceChildren(...items);
  list.hidden = !items.length;
}

function showWeek(day) {
  $('#week').replaceChildren(...weekOf(day).map((d) => {
    const { label, level } = DIFFS[dailyLevel(d)];
    const li = element('li');
    const bar = element('span', 'bar');
    bar.style.setProperty('--level', level);
    const name = element('span', 'weekday', dayName(d, { weekday: 'short' }));
    li.append(bar, name, ' ', element('span', 'week-level', label));
    if (d === day) li.setAttribute('aria-current', 'date');
    return li;
  }));
}

let shownDay = 0, asked = 0;
async function refresh() {
  const mine = ++asked;
  await loadRules();
  const day = today(), level = dailyLevel(day);
  const [account, results, streak, ...saves] = await Promise.all(
    [SAVE_KEYS.account, SAVE_KEYS.results, SAVE_KEYS.streak, ...LEVEL_IDS.map((k) => SAVE_KEYS.daily + k)].map(storeGet));
  if (mine !== asked) return; // something changed meanwhile, and a newer refresh shows it
  const number = LEVEL_IDS.indexOf(level), result = results?.[`${day}-${number}`], signedIn = !!account?.token;
  if (day !== shownDay) showWeek(day);
  shownDay = day;
  showToday(day, level, saves[number], signedIn ? leaderboardNote(result) : '', streak);
  showStreak(day, streak);
  showUnfinished(day, level, saves);
  showCountdown();
  showLeaderboard({ day, number, signedIn, nickname: account?.nickname || '', sent: result?.state === 'sent' });
}
function showCountdown() {
  $('#nextIn').textContent = 'Next puzzle in ' + rulesText((p, cap) => rulesWasm._rules_until_next(Date.now(), p, cap));
}

// The button that opened the account window may be gone by the time it closes.
$('#accountDialog').addEventListener('close', () => {
  const now = document.activeElement;
  if (now === document.body || !now.checkVisibility()) $('.account-btn').focus();
});

refresh();
setInterval(() => { if (today() === shownDay) showCountdown(); else refresh(); }, 10000);
// Coming back to this tab after playing, or back online: show the latest results.
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
window.addEventListener('online', refresh);
// Signing in or out, a result reaching the server, or a game or streak arriving from another computer.
const shown = [SAVE_KEYS.account, SAVE_KEYS.results, SAVE_KEYS.streak];
onStoreChanged((changes) => {
  if (Object.keys(changes).some((k) => shown.includes(k) || k.startsWith(SAVE_KEYS.daily))) refresh();
});
})();
