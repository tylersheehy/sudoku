/* Ranked page: the player's rank, the main leaderboard, the latest games and how ranks work. Ranked games are played on
   the game page. Nothing is sent before signing in. Needs save-data.js, cloud.js, levels.js, scores.js (times), ranks.js
   player-rows.js and placement.js. Signing in is in shared/account-window.js. Load this file last. */
(() => {
'use strict';

const $ = (s) => document.querySelector(s);
const count = (n, word) => `${n.toLocaleString()} ${n === 1 ? word : word + 's'}`;
const levelName = (n) => DIFFS[LEVEL_IDS[n]]?.label || '';
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const REASONS = { 'gave up': 'Gave up', 'out of time': 'Not finished in time' };

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

/* ---------- Your rank ---------- */
function showStanding(player, playing = false) {
  const choosing = !!player?.can_choose && !playing;
  showStartChoice(choosing);
  $('#standingTop').hidden = $('#record').hidden = !player || choosing;
  $('#rankName').textContent = 'Your rank';
  $('#nextPuzzle').textContent = '';
  $('#placing').hidden = $('#decay').hidden = true;
  $('#hiddenLine').hidden = !player?.placement;
  showLadder(player && !choosing ? rankOf(player.points).rank : -1);
  if (!player || choosing) return;

  const { rank, tier, name, into, next } = rankOf(player.points);
  $('#standing').dataset.rank = RANKS[rank].toLowerCase();
  $('#badge').replaceChildren(rankEmblem(rank, tier));
  $('#rankName').textContent = name;
  $('#points').textContent = next ? `${into} of 100 points` : count(player.points, 'point');
  $('#progress').value = into;
  $('#toNext').textContent = pointsToNext(player.points);

  const level = levelName(player.difficulty);
  $('#nextPuzzle').textContent = level && `Next puzzle: ${level}` + (player.loss ? ` · a loss costs ${count(player.loss, 'point')}` : '');
  const left = player.placements_left;
  $('#placing').hidden = !(left > 0);
  $('#placing').textContent = player.placement ? `Placement: ${placementProgress(player.placement)}. Wins count double. ${placementStakes(player)}`
    : `In your first 5 games, wins count double and losses cost nothing. ${left} to go.`;

  $('#decay').textContent = decayText(player);
  $('#decay').hidden = !$('#decay').textContent;

  $('#wins').textContent = player.wins.toLocaleString();
  $('#losses').textContent = player.losses.toLocaleString();
  $('#streak').textContent = player.streak.toLocaleString();
  $('#best').textContent = player.placement ? '–' : rankOf(player.best).name; // decided when the placement ends
}

function showLadder(mine) {
  $('#ladder').replaceChildren(...RANKS.map((name, i) => {
    const li = element('li');
    li.append(rankEmblem(i), element('b', '', name), element('small', '', DIFFS[RANK_LEVELS[i]].label + ' puzzles'));
    if (i === mine) {
      li.setAttribute('aria-current', 'true');
      li.append(element('span', 'here', 'You are here'));
    }
    return li;
  }));
}

/* ---------- Leaderboard ---------- */
function entryRow(entry, me) {
  const mine = entry.user_id === me?.user_id;
  const tr = element('tr', mine ? 'mine' : '');
  const { rank, name } = rankOf(entry.points);
  // The name, with its badge in front and its rank underneath.
  const head = nameCell(entry, mine), who = element('span', 'who'), text = element('span');
  text.append(...head.childNodes, element('small', '', name));
  who.append(rankEmblem(rank), text);
  head.append(who);
  const points = tableCell('td', entry.points.toLocaleString()), wins = tableCell('td', entry.wins.toLocaleString());
  points.className = wins.className = 'num';
  tr.append(tableCell('td', String(entry.rank)), head, points, wins, reportCell(entry, mine));
  return tr;
}
let shownBoard = '';
function showBoard({ entries, me }, named) {
  $('#nameLine').hidden = named;
  // An unchanged list is left alone, so coming back to the tab doesn't lose the player's place.
  const board = JSON.stringify([entries, me]);
  if (board === shownBoard) return;
  shownBoard = board;
  const focused = document.activeElement.closest('#boardRows [data-user]')?.dataset.user;
  const rows = entries.map((e) => entryRow(e, me));
  if (me && !entries.some((e) => e.user_id === me.user_id)) { // below the top 50
    rows.push(entryRow(me, me));
    rows.at(-1).classList.add('apart');
  }
  $('#boardRows').replaceChildren(...rows);
  if (focused) ($(`#boardRows [data-user="${focused}"]`) || $('#board')).focus();
  $('#board').hidden = !rows.length;
  $('#boardEmpty').hidden = !!rows.length || !$('#hiddenLine').hidden; // it says to finish a game to be listed
}
handleReports($('#boardRows'), $('#reportText'));

/* ---------- Latest games ---------- */
function showRecent(games) {
  $('#recentSection').hidden = !games.length;
  $('#recent').replaceChildren(...games.map((g) => {
    const li = element('li');
    const when = new Date(g.finished_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const how = g.won ? fmt(Math.floor(g.elapsed_ms / 1000))
      : g.reason === 'mistakes' ? (g.mistakes === 1 ? 'A wrong digit' : 'Three mistakes') : REASONS[g.reason] || 'Lost';
    const change = element('span', 'change' + (g.change > 0 ? ' up' : g.change < 0 ? ' down' : ''), signed(g.change));
    change.append(element('span', 'vh', Math.abs(g.change) === 1 ? ' point' : ' points'));
    li.append(element('b', '', `${g.won ? 'Won' : 'Lost'} · ${levelName(g.difficulty)}`), element('small', '', `${how} · ${when}`), change);
    return li;
  }));
}

/* ---------- Loading ---------- */
function problemText(err) {
  if (err.status === 0) return 'The server could not be reached. Check your connection and try again.';
  if (err.status === 404) return 'Ranked games are not open yet. Try again later.';
  return 'Your rank could not be loaded. Try again later.';
}
function showProblem(text) {
  $('#problem').textContent = text;
  $('#problemLine').hidden = !text;
  $('#announce').textContent = text;
}

let asked = 0, shownFor = null; // which account the page shows; null before the first look
async function refresh() {
  const mine = ++asked;
  const [account, cached, game, result] = await Promise.all(
    [SAVE_KEYS.account, SAVE_KEYS.rank, SAVE_KEYS.ranked, SAVE_KEYS.rankedResult].map(storeGet));
  if (mine !== asked) return;
  const signedIn = !!account?.token, who = signedIn ? account.id || 'someone' : '';
  $('#invite').hidden = signedIn;
  $('#standing').hidden = !signedIn;
  if (who !== shownFor) { // someone else, or nobody: start again with an empty page
    shownBoard = '';
    $('#boardRows').replaceChildren();
    $('#boardSection').hidden = $('#recentSection').hidden = true;
    $('#reportText').textContent = '';
    $('#how').open = !signedIn; // guests see the ranks they could climb
    shownFor = who;
    showProblem('');
  }
  if (!signedIn) {
    $('#inviteTitle').textContent = account?.expired ? 'You have been signed out' : 'Climb from Bronze to Legend';
    $('#inviteText').textContent = account?.expired ? 'Sign in again to see your rank and keep playing.'
      : 'Win ranked games to earn points. The puzzles get harder as you rise.';
    showLadder(-1);
    return;
  }
  // What this computer knows, at once. A game that is over but not sent yet no longer counts as being played.
  const over = !!game?.game && result?.id === game.game.id;
  const showPlay = (playing) => { $('#play').textContent = playing ? 'Continue your game' : 'Play ranked'; };
  $('#play').hidden = false;
  const playingHere = game?.status === 'playing' && !over;
  showPlay(playingHere);
  showStanding(isStanding(cached) ? cached : null, playingHere);

  let data;
  try {
    data = await askCloud('ranked');
  } catch (err) {
    if (mine !== asked) return;
    if (err.status === 401) return; // the account changes too, and the page then asks to sign in again
    if (err.status === 404) $('#play').hidden = true;
    showProblem(problemText(err));
    return;
  }
  if (mine !== asked) return;
  showProblem('');
  showStanding(data.player, data.playing);
  showPlay(data.playing && !(over && result.state === 'waiting'));
  $('#boardSection').hidden = false;
  showBoard(data, !!account.nickname);
  showRecent(data.recent || []);
}

$('#inviteArt').append(...RANKS.map((_, i) => rankEmblem(i)));
$('#retry').addEventListener('click', refresh);
refresh();
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
window.addEventListener('online', refresh);
chrome.storage?.onChanged.addListener((changes) => {
  // Signing in or out, a new name, or a finished game reaching the server. A renewed session changes nothing here.
  const before = changes[SAVE_KEYS.account]?.oldValue, now = changes[SAVE_KEYS.account]?.newValue;
  if (changes[SAVE_KEYS.rankedResult] || !!before?.token !== !!now?.token || before?.nickname !== now?.nickname || before?.id !== now?.id) refresh();
});
})();
