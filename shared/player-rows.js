/* Shared: parts of a leaderboard row that involve other players: their name and the button to report it. Needs cloud.js. */
'use strict';

function tableCell(tag, content) {
  const el = document.createElement(tag);
  el.append(content);
  return el;
}
// Names come from other players, so they are only ever added as text.
function nameCell(entry, mine) {
  const name = tableCell('th', mine ? `${entry.nickname} (you)` : entry.nickname);
  name.scope = 'row';
  return name;
}
function reportCell(entry, mine) {
  if (mine) return tableCell('td', '');
  const b = tableCell('button', 'Report');
  b.type = 'button';
  b.dataset.user = entry.user_id;
  b.dataset.nickname = entry.nickname;
  b.setAttribute('aria-label', `Report the name ${entry.nickname}`);
  return tableCell('td', b);
}
// Makes the Report buttons in `rows` work. `text` is a status line for the outcome.
function handleReports(rows, text) {
  rows.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-user]');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    b.setAttribute('aria-disabled', 'true');
    try {
      await askCloud('report', { user: +b.dataset.user });
      if (!b.isConnected) return;
      b.textContent = 'Reported';
      b.setAttribute('aria-label', 'Reported the name ' + b.dataset.nickname);
      text.textContent = 'Thank you. The name will be hidden if other players report it too.';
    } catch (err) {
      if (!b.isConnected) return;
      b.removeAttribute('aria-disabled');
      text.textContent = 'The report could not be sent. Try again later.';
    }
  });
}
