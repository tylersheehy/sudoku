// Loads the original JavaScript solver and game rules, with Math.random replaced by a seeded generator.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attemptStream } from './random.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// The solver moves to tests/reference-js/ once the extension stops shipping it.
const find = (...choices) => {
  const hit = choices.map((c) => path.join(root, c)).find((p) => fs.existsSync(p));
  if (!hit) throw new Error('Missing reference file: ' + choices.join(' or '));
  return fs.readFileSync(hit, 'utf8');
};

let stream = null;
const context = vm.createContext({ nextRandom: () => stream.fraction(), console, setTimeout });
vm.runInContext('Math.random = nextRandom;', context);
for (const f of ['solver-basics.js', 'solver-techniques.js', 'puzzle-maker.js']) {
  vm.runInContext(find('tests/reference-js/' + f, 'shared/' + f), context, { filename: f });
}
// The rules call these to redraw and save; the fixtures only need the rules themselves.
vm.runInContext(`
  const SAVE_KEYS = { game: 'game', scores: 'scores', stats: 'stats' };
  const storeSet = () => {}, storeGet = async () => null, confirmEl = {}, document = {};
  const render = () => {}, showGain = () => {}, recordScore = () => 0;
  const total = () => Math.round(S.score * DIFFS[S.diff].mult);
`, context);
vm.runInContext(find('tests/reference-js/game-rules.js', 'game/game-rules.js'), context, { filename: 'game-rules.js' });

export const js = vm.runInContext('({ search, attempt, rate, DIFFS, input, erase, undo, hint, giveUp })', context);
export const LEVELS = Object.keys(js.DIFFS);
export const TYPES = Object.keys(vm.runInContext('TYPE_LEVEL', context));
export const TYPE_LEVEL = vm.runInContext('TYPE_LEVEL', context);
export const TECH_NAMES = ['Naked single', 'Hidden single', 'Locked candidates', 'Naked pair', 'Hidden pair',
  'Naked triple', 'Hidden triple', 'X-Wing', 'XY-Wing', 'Swordfish', 'Forcing chain'];
export const NESTED = 0xFE;
export const techId = (name) => (name === 'Nested guessing' ? NESTED : TECH_NAMES.indexOf(name));

export const useStream = (s) => { stream = s; };
const setup = vm.runInContext(`((diff, puzzle, solution) => {
  S = Object.assign(fresh(diff), { puzzle, solution, values: puzzle.slice(), busy: false });
})`, context);
export const newGame = (level, puzzle, solution) => setup(LEVELS[level], Array.from(puzzle), Array.from(solution));
export const game = () => vm.runInContext('S', context);

// generate() and generatePractice() from puzzle-maker.js, with an attempt limit in place of the time budget.
export function generate(seed, level, type, maxAttempts) {
  const diff = LEVELS[level], want = js.DIFFS[diff].level, cap = js.DIFFS[diff].cap;
  let best = null;
  for (let k = 0; k < maxAttempts; k++) {
    useStream(attemptStream(seed, k));
    const a = js.attempt(diff), lv = a.rating.level;
    const hit = type ? a.rating.used.includes(type) : lv >= want && lv <= cap;
    if (hit) return { ...a, hit: 1, index: k };
    if (type || !best || Math.abs(lv - want) < Math.abs(best.rating.level - want)) best = { ...a, hit: 0, index: k };
  }
  return best;
}
