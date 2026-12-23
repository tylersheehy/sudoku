/* Daily puzzles page: the leaderboard window for one of today's puzzles. Needs cloud.js, levels.js, scores.js,
   daily-dates.js and dialogs.js. */
(() => {
'use strict';

const $ = (s) => document.querySelector(s);
const dialog = $('#boardDialog'), text = $('#boardText'), rows = $('#boardRows'), scroll = $('#boardScroll');

function cellOf(tag, content) {
  const el = document.createElement(tag);
  el.append(content);
  return el;
}
// Names come from other players, so they are only ever added as text.
function entryRow(entry, me) {
  const mine = entry.user_id === me?.user_id;
  const tr = document.createElement('tr');
  if (mine) tr.className = 'mine';
  const name = cellOf('th', mine ? `${entry.nickname} (you)` : entry.nickname);
  name.scope = 'row';
  const badge = skillRanks.badge(entry.division);
  if (badge) name.append(badge);
  let report = '';
  if (!mine) {
    report = cellOf('button', 'Report');
    report.type = 'button';
    report.dataset.user = entry.user_id;
    report.dataset.nickname = entry.nickname;
    report.setAttribute('aria-label', `Report the name ${entry.nickname}`);
  }
  tr.append(cellOf('td', String(entry.rank)), name, cellOf('td', String(entry.hints_used)), cellOf('td', fmt(Math.floor(entry.elapsed_ms / 1000))), cellOf('td', report));
  return tr;
}

let asked = 0;
async function open(diff) {
  const day = today(), mine = ++asked;
  $('#boardTitle').textContent = `${DIFFS[diff].label}, ${dayName(day)}`;
  text.textContent = 'Loading…';
  rows.replaceChildren();
  skillRanks.show(null);
  scroll.hidden = true;
  dialog.showModal();
  let board;
  try {
    board = await askCloud('leaderboard', { day, difficulty: LEVEL_IDS.indexOf(diff) });
  } catch (err) {
    if (mine === asked) text.textContent = err.status === 401 ? 'You have been signed out. Sign in again to see the leaderboard.' : 'The leaderboard could not be loaded. Try again later.';
    return;
  }
  if (mine !== asked) return; // another level was opened meanwhile
  skillRanks.show(board);
  const { entries, me } = board;
  const list = entries.map((e) => entryRow(e, me));
  if (me && !entries.some((e) => e.user_id === me.user_id)) list.push(entryRow(me, me)); // below the top 50
  rows.replaceChildren(...list);
  scroll.hidden = !list.length;
  text.textContent = list.length ? 'Fewest hints first, then the fastest time.' : 'Nobody is on this leaderboard yet.';
}

$('#dailies').addEventListener('click', (e) => {
  const diff = e.target.closest('[data-board]')?.dataset.board;
  if (diff) open(diff);
});
rows.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-user]');
  if (!b || b.getAttribute('aria-disabled') === 'true') return;
  const board = asked;
  b.setAttribute('aria-disabled', 'true');
  try {
    await askCloud('report', { user: +b.dataset.user });
    if (board !== asked) return;
    b.textContent = 'Reported';
    b.setAttribute('aria-label', 'Reported the name ' + b.dataset.nickname);
    text.textContent = 'Thank you. The name will be hidden if other players report it too.';
  } catch (err) {
    if (board !== asked) return;
    b.removeAttribute('aria-disabled');
    text.textContent = 'The report could not be sent. Try again later.';
  }
});
enableLightDismiss(dialog);
})();
