/* Ranked page: a new player chooses where to start. The server decides whether the choice counts and runs the placement.
   Needs levels.js and ranks.js. Used by ranked.js. */
'use strict';

const START_RANKS = 4; // Bronze to Emerald
const PLAY_ADDRESS = '../game/game.html#ranked=new';

function showStartChoice(show) {
  const box = document.querySelector('#startChoice');
  if (show && !box.querySelector('input')) document.querySelector('#starts').append(...RANKS.slice(0, START_RANKS).map(startOption));
  box.hidden = !show;
  describeStart(show ? Number(box.querySelector('input:checked').value) : 0);
}
function startOption(name, i) {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: 'start', value: String(i), defaultChecked: i === 0 });
  input.addEventListener('change', () => describeStart(i));
  const rank = document.createElement('b'), level = document.createElement('small');
  rank.textContent = name;
  level.textContent = DIFFS[RANK_LEVELS[i]].label + ' puzzles';
  label.append(rankEmblem(i), rank, level, input);
  return label;
}
function describeStart(level) {
  document.querySelector('#play').href = PLAY_ADDRESS + (level ? '&level=' + level : '');
  document.querySelector('#startText').textContent = (level
    ? 'Play 5 games to find your rank, up to Emerald\u00a0III. Your third loss moves you down.'
    : 'The usual start. In your first 5 games, wins count double and losses cost nothing.')
    + ' One wrong digit loses a game. You can choose only once.';
}
