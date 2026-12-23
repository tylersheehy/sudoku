/* Shared: the names of the difficulty levels and solving techniques, in the order the engine numbers them.
   Changing an order breaks saved games and daily puzzles. */
const DIFFS = {
  easy:   { label: 'Easy',   level: 1, mult: 1 },
  medium: { label: 'Medium', level: 2, mult: 1.5 },
  hard:   { label: 'Hard',   level: 3, mult: 2 },
  expert: { label: 'Expert', level: 4, mult: 3 },
  evil:   { label: 'Evil',   level: 5, mult: 4 },
  insane: { label: 'Insane', level: 6, mult: 5 },
};
const LEVEL_IDS = Object.keys(DIFFS);

// Each technique that has a lesson, and the level of puzzle that first needs it.
const TYPE_LEVEL = {
  'naked-single': 1, 'hidden-single': 2,
  'pointing': 3, 'claiming': 3, 'naked-pair': 3, 'hidden-pair': 3,
  'naked-triple': 4, 'hidden-triple': 4, 'x-wing': 4,
  'xy-wing': 5, 'swordfish': 5, 'forcing': 6,
};
const TYPE_IDS = Object.keys(TYPE_LEVEL);
const levelForType = (type) => LEVEL_IDS.find((k) => DIFFS[k].level === TYPE_LEVEL[type]);
