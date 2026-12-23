/* Daily puzzle page: today's leaderboard. daily.js says when something it depends on has changed. Nothing is asked of
   the server unless the player is signed in. Needs cloud.js, scores.js (times) and player-rows.js. */
'use strict';

const showLeaderboard = (() => {
const $ = (s) => document.querySelector(s);
const text = $('#boardText'), rows = $('#boardRows'), table = $('#boardTable'), loading = $('#boardLoading');
const FRESH_MS = 60000, RETRY_MS = 10000; // coming back to the tab after this long loads it again

function entryRow(entry, me) {
  const mine = entry.user_id === me?.user_id;
  const tr = document.createElement('tr');
  if (mine) tr.className = 'mine';
  // A button that was already used says "Reported", so keep it when the list is loaded again.
  const report = !mine && rows.querySelector(`[data-user="${entry.user_id}"]`)?.closest('td');
  tr.append(tableCell('td', String(entry.rank)), nameCell(entry, mine), tableCell('td', String(entry.hints_used)),
    tableCell('td', fmt(Math.floor(entry.elapsed_ms / 1000))), report || reportCell(entry, mine));
  return tr;
}

function show({ entries, me }) {
  const focused = rows.contains(document.activeElement) ? document.activeElement : null;
  const list = entries.map((e) => entryRow(e, me));
  if (me && !entries.some((e) => e.user_id === me.user_id)) list.push(entryRow(me, me)); // below the top 50
  rows.replaceChildren(...list);
  focused?.focus();
  table.hidden = !list.length;
}

// Replaces this file's own message, but not one about a report.
let said = '';
function say(message) {
  if (message || text.textContent === said) text.textContent = message;
  said = message;
}

let asked = 0, shownFor = '', loadedAt = 0;
async function load(day, difficulty) {
  const mine = ++asked;
  loadedAt = Date.now();
  loading.hidden = !table.hidden;
  try {
    const board = await askCloud('leaderboard', { day, difficulty });
    if (mine !== asked) return; // signed out, or a newer list is on its way
    show(board);
    say(table.hidden ? 'Nobody is on the leaderboard yet.' : '');
  } catch (err) {
    if (mine !== asked) return;
    loadedAt -= FRESH_MS - RETRY_MS; // try again sooner, when something changes or the player comes back
    say(err.status === 401 ? 'You have been signed out. Sign in again to see the leaderboard.' : 'The leaderboard could not be loaded. Try again later.');
  }
  loading.hidden = true;
}
function clear() {
  asked++;
  rows.replaceChildren();
  table.hidden = loading.hidden = true;
  text.textContent = said = '';
}

handleReports(rows, text);

// day and number (the level's) choose the puzzle. sent: the player's own time has reached the server.
let shownPuzzle = '';
return ({ day, number, signedIn, nickname, sent }) => {
  $('#nameHint').hidden = !signedIn || !!nickname;
  const puzzle = signedIn ? `${day}-${number}` : '', wanted = signedIn ? `${puzzle} ${sent} ${nickname}` : '';
  if (puzzle !== shownPuzzle) clear();
  shownPuzzle = puzzle;
  if (signedIn && (wanted !== shownFor || Date.now() - loadedAt > FRESH_MS)) {
    shownFor = wanted;
    load(day, number);
  } else if (!signedIn) shownFor = '';
};
})();
