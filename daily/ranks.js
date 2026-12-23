// Division 1 is Bronze I, division 24 is Legend III. Ratings and divisions come from the server.
'use strict';

const skillRanks = (() => {
  const names = ['Bronze', 'Silver', 'Gold', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Legend'];
  const tiers = ['I', 'II', 'III'];
  const valid = (n) => Number.isInteger(n) && n >= 1 && n <= names.length * tiers.length;
  const name = (n) => names[Math.floor((n - 1) / 3)];
  const label = (n) => name(n) + ' ' + tiers[(n - 1) % 3];

  function emblem(rank, tier) {
    const mark = document.createElement('span');
    mark.className = 'emblem';
    mark.setAttribute('aria-hidden', 'true');
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', 'ranks.svg#' + rank.toLowerCase());
    svg.append(use);
    mark.append(svg);
    for (let i = 0; i < tier; i++) mark.append(document.createElement('i'));
    return mark;
  }
  function badge(n) {
    if (!valid(n)) return null;
    const el = document.createElement('span');
    el.className = 'skill-badge';
    el.append(emblem(name(n), 1 + (n - 1) % 3), label(n));
    return el;
  }

  const key = document.querySelector('#rankKey');
  for (const [i, rank] of names.entries()) {
    const item = document.createElement('li');
    item.append(emblem(rank, 0), rank, document.createElement('br'), i * 300 + '+');
    key.append(item);
  }

  function show(board) {
    const section = document.querySelector('#skill'), box = document.querySelector('#mySkill');
    section.hidden = true;
    box.replaceChildren();
    document.querySelector('#rankGuide').open = false;
    if (!board || !Object.hasOwn(board, 'my_skill')) return; // older server
    const skill = board.my_skill;
    if (skill === null) {
      box.textContent = 'No rank to show yet. Finish a ranked daily to earn one.';
    } else {
      const n = skill?.division;
      if (!valid(n) || !Number.isInteger(skill.rating) || skill.rating < 0 || Math.floor(skill.rating / 100) !== n - 1) return;
      const points = document.createElement('span');
      points.className = 'rating';
      points.textContent = skill.rating + ' points';
      const progress = document.createElement('span');
      progress.className = 'rank-next';
      const left = 100 - skill.rating % 100;
      progress.textContent = valid(n + 1) ? `${left} ${left === 1 ? 'point' : 'points'} to ${label(n + 1)}` : 'Highest division';
      box.append(badge(n), points, progress);
    }
    section.hidden = false;
  }
  return { badge, show };
})();
