/* Home page: ranked games, a new game or the saved one, the daily puzzle, the lessons, statistics, the best ranked
   players and your top scores.
   Needs save-data.js, levels.js, scores.js, daily-dates.js, cloud.js, ranks.js, dialogs.js and lesson-list.js. Signing in is in account-window.js. Load this file last. */
(() => {
'use strict';

const $ = (s) => document.querySelector(s);
const menu = $('#newMenu');
let saved = null; // the game in progress, if any

$('#today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

/* ---------- New game menu ---------- */
// One button per level. Choosing one opens the game page, which starts a fresh puzzle when it sees #new=<level>.
$('#menuLevels').innerHTML = Object.keys(DIFFS).map((k) =>
  `<button value="${k}">${DIFFS[k].label} <small>×${DIFFS[k].mult}</small></button>`).join('');

$('#newBtn').addEventListener('click', () => {
  $('#newMenuWarn').hidden = !saved;
  const current = saved ? saved.diff : 'medium';
  menu.querySelectorAll('.menu-levels button').forEach((b) => {
    b.autofocus = b.value === current;
    if (b.value === current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  menu.returnValue = '';
  menu.showModal();
});
menu.addEventListener('close', () => {
  const choice = menu.returnValue;
  menu.returnValue = '';
  if (DIFFS[choice]) location.href = '../game/game.html#new=' + choice;
});
enableLightDismiss(menu);

/* ---------- Friend challenge dialog ---------- */
const challengeMenu = $('#challengeMenu'), challengeInput = $('#challengeInput'), challengeError = $('#challengeError');
function extractCode(input) {
  const text = String(input || '').trim();
  const hashMatch = /(?:^|[#?&])challenge=([0-9A-Za-z]+)/.exec(text);
  if (hashMatch) return hashMatch[1];
  if (/^[0-9A-Za-z]+$/.test(text)) return text;
  const tokenMatch = /[0-9A-Za-z]{40,80}/.exec(text);
  return tokenMatch ? tokenMatch[0] : '';
}
function setChallengeError(msg) {
  challengeError.textContent = msg;
  challengeInput.setAttribute('aria-invalid', String(!!msg));
}
$('#challengeOpenBtn').addEventListener('click', () => {
  challengeInput.value = '';
  setChallengeError('');
  challengeMenu.showModal();
  challengeInput.focus();
});
challengeInput.addEventListener('input', () => setChallengeError(''));
$('#challengeCancel').addEventListener('click', () => challengeMenu.close());
$('#challengeForm').noValidate = true;
$('#challengeForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = extractCode(challengeInput.value);
  if (!code) {
    setChallengeError('Paste a valid challenge code or link.');
    challengeInput.focus();
    return;
  }
  challengeMenu.close();
  location.href = `../game/game.html#challenge=${encodeURIComponent(code)}`;
});
enableLightDismiss(challengeMenu);

/* ---------- Continue ---------- */
function showContinue(g) {
  // A game stopped at three mistakes can still be carried on, so it is offered too.
  const ok = g && DIFFS[g.diff] && (g.status === 'playing' || g.status === 'failed') && (g.state || g.values); // `values`: saved by version 1.0.x
  saved = ok ? g : null;
  $('#continue').hidden = !ok;
  if (!ok) return;
  const lesson = g.practice && LESSONS.find((l) => l.id === g.practice);
  $('#continueInfo').textContent = `· ${lesson ? 'Practice: ' + lesson.title : DIFFS[g.diff].label} · ${fmt(g.seconds | 0)}`;
}

/* ---------- Ranked: from what the server last said; nothing is asked here ---------- */
function showRanked(account, player, game, result) {
  const signedIn = !!account?.token, known = signedIn && isStanding(player);
  const { rank, tier, name } = rankOf(known ? player.points : 0);
  $('#rankedCard').dataset.rank = known ? RANKS[rank].toLowerCase() : 'legend';
  $('#rankedBadge').replaceChildren(known ? rankEmblem(rank, tier) : rankEmblem(RANKS.length - 1));
  $('#rankedTitle').textContent = known ? name : 'Climb from Bronze to Legend';
  $('#rankedBar').hidden = !known;
  $('#rankedBar').value = known ? rankOf(player.points).into : 0;
  $('#rankedInfo').textContent = known && player.placement ? `Placement: ${placementProgress(player.placement)}` : known ? decayText(player, true) || pointsToNext(player.points) : 'Win ranked games to earn points. The puzzles get harder as you rise.';
  const playing = signedIn && game?.status === 'playing' && !!game.game && result?.id !== game.game.id;
  $('#playRanked').textContent = playing ? 'Continue ranked' : 'Play ranked';
  // Guests go to the Ranked page, which explains it and has the sign-in button. New players choose where to start there.
  $('#playRanked').href = playing || (known && !mayChoose(player)) ? '../game/game.html#ranked=new' : '../ranked/ranked.html';
  $('#rankedMore').hidden = !signedIn;
}

/* ---------- Daily puzzle ---------- */
function showDaily(saves, streak) {
  const day = today(), diff = dailyLevel(day), saved = saves[LEVEL_IDS.indexOf(diff)];
  const state = saved?.day !== day ? 'The same puzzle for everyone.'
    : saved.status === 'won' ? 'Solved.'
    : saved.status === 'gaveup' ? 'Solution revealed.' : 'In progress. The clock is running.';
  $('#dailyInfo').textContent = `${DIFFS[diff].label} today. ${state}`;
  const days = streakNow(streak);
  $('#dailyStreak').hidden = !days;
  $('#dailyStreak').textContent = `${days}-day streak` + (streak?.day === day ? '' : '. Solve today to keep it.');
}

/* ---------- Lessons ---------- */
function showLessons(done) {
  const n = LESSONS.filter((l) => done[l.id]).length;
  $('#lessonInfo').textContent = n === 0
    ? `${LESSONS.length} lessons, from the basics to forcing chains.`
    : `${n} of ${LESSONS.length} done. ${n === LESSONS.length ? 'All finished.' : 'Next: ' + LESSONS.find((l) => !done[l.id]).title + '.'}`;
  $('#lessonBar').style.width = Math.round((n / LESSONS.length) * 100) + '%';
}

/* ---------- Statistics card: a one-line teaser; the full numbers are on the Statistics page ---------- */
function showStatsTeaser(stats) {
  const t = summarize(stats, Object.keys(DIFFS));
  $('#statsInfo').textContent = t.started
    ? `${t.solved.toLocaleString()} won of ${t.started.toLocaleString()} started · ${Math.round(t.winRate * 100)}% win rate`
    : 'Games, wins and times for every difficulty.';
}

/* ---------- Leaderboard: the five best ranked players, and the player's own place. Asked for only when signed in ---------- */
const span = (className, text, tag = 'span') => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text; // names come from other players, so they are only ever added as text
  return el;
};
function leaderRow(entry, me) {
  const mine = entry.user_id === me?.user_id, { rank, name } = rankOf(entry.points);
  const li = document.createElement('li'), who = span('who', '');
  if (mine) li.className = 'mine';
  who.append(span('', mine ? `${entry.nickname} (you)` : entry.nickname, 'b'), span('', name, 'small'));
  li.append(span('place', String(entry.rank)), rankEmblem(rank), who, span('pts', entry.points.toLocaleString() + ' points'));
  return li;
}
let asked = 0;
async function showLeaders() {
  const mine = ++asked;
  await loadRules();
  const account = await storeGet(SAVE_KEYS.account), signedIn = !!account?.token;
  if (mine !== asked) return;
  const list = $('#leaders'), note = (text) => { $('#leadersNote').textContent = text; $('#leadersNote').hidden = !text; };
  $('#leadersSignIn').hidden = signedIn;
  $('#fullBoard').hidden = !signedIn;
  if (!signedIn) {
    list.replaceChildren();
    list.hidden = true;
    note('See the best players and where you stand.');
    return;
  }
  if (list.hidden) note('Loading…');
  let board;
  try {
    board = await askCloud('ranked');
  } catch (err) {
    // A list already on the page stays. After a 401 the account changes, and this runs again.
    if (mine === asked && list.hidden) note(err.status === 404 ? 'Ranked games are not open yet.' : 'The leaderboard could not be loaded. Try again later.');
    return;
  }
  if (mine !== asked) return;
  const { entries, me } = board, top = entries.slice(0, 5), rows = top.map((e) => leaderRow(e, me));
  if (me && !top.some((e) => e.user_id === me.user_id)) {
    rows.push(leaderRow(me, me));
    rows.at(-1).classList.add('apart');
  }
  list.replaceChildren(...rows);
  list.hidden = !rows.length;
  note(!rows.length ? 'Nobody is on the leaderboard yet.' : account.nickname ? '' : 'Choose a name in your account to be listed.');
}

/* ---------- Top 5 scores ---------- */
function showScores(scores) {
  const top = scores.slice().sort((a, b) => b.score - a.score || a.seconds - b.seconds).slice(0, 5);
  const list = $('#scoreList');
  list.textContent = '';
  if (!top.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No solved puzzles yet. Finish a game without giving up and it will be listed here.';
    list.appendChild(li);
    return;
  }
  top.forEach((e, k) => {
    const li = document.createElement('li');
    const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = String(k + 1);
    const sc = document.createElement('span'); sc.className = 'sc'; sc.textContent = Math.round(e.score).toLocaleString() + ' points';
    const mt = document.createElement('span'); mt.className = 'mt'; mt.textContent = `${DIFFS[e.diff].label} · solved in ${fmt(e.seconds | 0)}`;
    li.append(rk, sc, mt);
    list.appendChild(li);
  });
}

/* ---------- Start-up ---------- */
async function refresh() {
  await loadRules();
  const [account, rank, ranked, rankedResult, streak, game, oldGame, rawScores, rawStats, done, ...dailies] = await Promise.all(
    [SAVE_KEYS.account, SAVE_KEYS.rank, SAVE_KEYS.ranked, SAVE_KEYS.rankedResult, SAVE_KEYS.streak, SAVE_KEYS.game, SAVE_KEYS.oldGame, SAVE_KEYS.scores, SAVE_KEYS.stats, SAVE_KEYS.lessons,
      ...LEVEL_IDS.map((k) => SAVE_KEYS.daily + k)].map(storeGet));
  const scores = cleanScores(rawScores);
  showRanked(account, rank, ranked, rankedResult);
  showContinue(game || oldGame);
  showDaily(dailies, streak);
  showLessons(done && typeof done === 'object' ? done : {});
  showStatsTeaser(cleanStats(rawStats, scores));
  showScores(scores);
}
refresh();
showLeaders();
// Coming back to this tab after playing: show the latest scores and saved game.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  refresh();
  showLeaders();
});
// Signing in here brings the account's games and scores.
onStoreChanged((changes) => {
  if (!document.hidden) refresh();
  // The leaderboard is asked for again only when the player or their name changes, or a ranked game has been counted.
  const { oldValue: before, newValue: now } = changes[SAVE_KEYS.account] || {};
  if (changes[SAVE_KEYS.rankedResult] || !!before?.token !== !!now?.token || before?.nickname !== now?.nickname || before?.id !== now?.id) showLeaders();
});
})();
