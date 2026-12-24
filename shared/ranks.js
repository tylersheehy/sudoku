/* Shared: rank badges and points. 100 points make a division, three divisions a rank. The points come from the server
   (server/ranked.cpp). The pictures are in ranks.svg and the styles in ranks.css. */
'use strict';

const RANKS = ['Bronze', 'Silver', 'Gold', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Legend'];
const DIVISIONS = ['I', 'II', 'III'];
const RANK_LEVELS = ['easy', 'medium', 'hard', 'expert', 'evil', 'insane', 'insane', 'insane']; // the puzzles each rank gets
const RANK_IMAGES = new URL('ranks.svg', document.currentScript.src).href;

// { rank: 0-7, tier: 0-2, name: 'Gold II', into: 0-100 points into the division, next: the division above, or '' }
function rankOf(points) {
  const n = Math.min(23, Math.max(0, Math.floor(points / 100)));
  const label = (k) => `${RANKS[Math.floor(k / 3)]} ${DIVISIONS[k % 3]}`;
  return { rank: Math.floor(n / 3), tier: n % 3, name: label(n), into: Math.min(100, points - n * 100), next: n < 23 ? label(n + 1) : '' };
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
function pointsToNext(points) {
  const { into, next } = rankOf(points), left = 100 - into;
  return next ? `${left} ${left === 1 ? 'point' : 'points'} to ${next}` : 'The top division. Your points have no limit.';
}
/* Placement: a new player chose a higher start, and these games decide their rank. placement: { games_left, losses }. */
const PLACEMENT_GAMES = 5, PLACEMENT_LOSSES = 3, PLACEMENT_TOP = 1199; // the top of Emerald III
// "game 2 of 5" for the current or next game. "2 games to go" with `after`, or once losses have moved the player down.
function placementProgress({ games_left: left, losses }, after = false) {
  if (after || losses >= PLACEMENT_LOSSES) return `${left} ${left === 1 ? 'game' : 'games'} to go`;
  return `game ${PLACEMENT_GAMES + 1 - left} of ${PLACEMENT_GAMES}`;
}
function placementStakes({ points, placement: { losses } }) {
  const left = PLACEMENT_LOSSES - losses;
  if (left > 0) return left === 1 ? 'One more loss moves you down a rank.' : `${left} more losses would move you down a rank.`;
  return rankOf(points).rank ? 'Each loss now moves you down a rank.' : 'You are in the lowest rank, so a loss costs nothing.';
}
// What not playing costs: Diamond and above lose 10 points a day after 30 days (server/ranked.cpp). '' if there is nothing
// to say. With `soon`, only in the last week or once points are being lost.
function decayText({ points, decay }, soon = false) {
  if (!decay) return '';
  if (decay.lost > 0) {
    const lost = `You lost ${decay.lost} points by not playing.`;
    return points >= 1200 ? `${lost} Finish a ranked game to stop losing 10 a day.` : `${lost} You won\u2019t lose any more in Emerald.`;
  }
  const days = Math.floor((decay.starts_at - Date.now()) / 86400000);
  if (soon && days >= 7) return '';
  const when = days < 1 ? 'today' : days === 1 ? 'within a day' : `within ${days} days`;
  return `Finish a ranked game ${when} to keep your points.`;
}
// Whether the player may still choose where to start. An old saved standing doesn't say, so count the games.
const mayChoose = (player) => player.can_choose ?? (!player.wins && !player.losses);
// Whether `player` is a standing as the server sends it (SAVE_KEYS.rank).
const isStanding = (player) => Number.isFinite(player?.points) && player.points >= 0;
