/* Shared: rank badges and points. 100 points make a division, three divisions a rank. The points come from the server
   (server/ranked.cpp). The pictures are in ranks.svg and the styles in ranks.css. */
'use strict';

const RANKS = ['Bronze', 'Silver', 'Gold', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Legend'];
const DIVISIONS = ['I', 'II', 'III'];
const RANK_LEVELS = ['easy', 'medium', 'hard', 'expert', 'evil', 'insane', 'insane', 'insane']; // the puzzles each rank gets
const RANK_IMAGES = new URL('ranks.svg', document.currentScript.src).href;

// { rank: 0-7, tier: 0-2, name: 'Gold II', into: 0-100 points into the division, next: the division above, or '' }
function rankOf(points) {
  rulesWasm._rules_rank_of(points | 0, rulesBuf);
  const [rank, tier, into, hasNext] = rulesInts(4);
  const name = rulesText((p, cap) => rulesWasm._rules_rank_name(points | 0, p, cap));
  const next = hasNext ? `${RANKS[Math.floor((rank * 3 + tier + 1) / 3)]} ${DIVISIONS[(rank * 3 + tier + 1) % 3]}` : '';
  return { rank, tier, name, into, next };
}

// The badge alone, as decoration: always put the rank's name in text beside it. `tier` 0-2 adds the small diamonds.
function rankEmblem(rank, tier = -1) {
  const mark = document.createElement('span');
  mark.className = 'emblem';
  mark.setAttribute('aria-hidden', 'true');
  mark.dataset.rank = RANKS[rank].toLowerCase(); // its colour, in ranks.css
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `${RANK_IMAGES}#${RANKS[rank].toLowerCase()}`);
  svg.append(use);
  mark.append(svg);
  for (let i = 0; i <= tier; i++) mark.append(document.createElement('i'));
  return mark;
}
// The badge and the name of the division.
function rankBadge(points) {
  const { rank, tier, name } = rankOf(points), el = document.createElement('span');
  el.className = 'rank-badge';
  el.append(rankEmblem(rank, tier), name);
  return el;
}
// "40 points to Gold III"
const pointsToNext = (points) => rulesText((p, cap) => rulesWasm._rules_points_to_next(points | 0, p, cap));
/* Placement: a new player chose a higher start, and these games decide their rank. placement: { games_left, losses }. */
const PLACEMENT_GAMES = 5, PLACEMENT_LOSSES = 3, PLACEMENT_TOP = 1199; // the top of Emerald III
// "game 2 of 5" for the current or next game. "2 games to go" with `after`, or once losses have moved the player down.
const placementProgress = ({ games_left: left, losses }, after = false) =>
  rulesText((p, cap) => rulesWasm._rules_placement_progress(left | 0, losses | 0, after ? 1 : 0, p, cap));
const placementStakes = ({ points, placement: { losses } }) =>
  rulesText((p, cap) => rulesWasm._rules_placement_stakes(points | 0, losses | 0, p, cap));
// What not playing costs: Diamond and above lose 10 points a day after 30 days (server/ranked.cpp). '' if there is nothing
// to say. With `soon`, only in the last week or once points are being lost.
function decayText({ points, decay }, soon = false) {
  if (!decay) return '';
  return rulesText((p, cap) => rulesWasm._rules_decay_text(points | 0, decay.lost | 0, decay.starts_at, soon ? 1 : 0, Date.now(), p, cap));
}
// Whether the player may still choose where to start. An old saved standing doesn't say, so count the games.
const mayChoose = (player) => player.can_choose ?? (!player.wins && !player.losses);
// Whether `player` is a standing as the server sends it (SAVE_KEYS.rank).
const isStanding = (player) => Number.isFinite(player?.points) && player.points >= 0;
