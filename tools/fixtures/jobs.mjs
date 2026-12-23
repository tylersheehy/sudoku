// The individual groups of fixtures. Each job is a list of text lines, so jobs can run in parallel.
import { SplitMix64, mix64, dailySeed, MAX_ATTEMPTS } from './random.mjs';
import { js, LEVELS, TYPES, TYPE_LEVEL, techId, generate, useStream, newGame, game } from './reference.mjs';
import { stepBytes, gameBytes, hex } from './encode.mjs';

const text = (g) => Array.from(g).join('');
const zeros = () => new Array(81).fill(0);

// seed level type limit | attempt hit clues solution level hardest used steps-checksum
function boardLine(seed, level, type, limit) {
  const a = generate(seed, level, type, limit);
  return [seed, level, type ? TYPES.indexOf(type) : -1, limit, a.index, a.hit, text(a.puzzle), text(a.solution),
    a.rating.level, techId(a.rating.hardest), a.rating.used.map((u) => TYPES.indexOf(u)).join(','),
    hex(stepBytes(a.puzzle))].join(' ');
}

export function boards({ level, from, to }) {
  const lines = [];
  for (let i = from; i < to; i++) lines.push(boardLine(mix64(BigInt(level * 1000000 + i)), level, null, MAX_ATTEMPTS));
  return lines;
}

// Too few attempts to succeed: checks which near miss is returned.
export function fallbacks({ count }) {
  const lines = [];
  for (let level = 2; level < 6; level++) {
    for (let i = 0; i < count; i++) lines.push(boardLine(mix64(BigInt(7000000 + level * 1000 + i)), level, null, 4));
  }
  return lines;
}

export function practice({ type, index, limit }) {
  const level = LEVELS.findIndex((k) => js.DIFFS[k].level === TYPE_LEVEL[type]);
  return [boardLine(mix64(BigInt(8000000 + TYPES.indexOf(type) * 1000 + index)), level, type, limit)];
}

// day level clues solution
export function dailies({ days }) {
  const lines = [];
  for (const day of days) {
    for (let level = 0; level < 6; level++) {
      const a = generate(dailySeed(day, level), level, null, MAX_ATTEMPTS);
      lines.push([day, level, text(a.puzzle), text(a.solution)].join(' '));
    }
  }
  return lines;
}

// Odd grids: grid limit | count first-solution steps-checksum
export function grids({ count }) {
  const rng = new SplitMix64(99n), lines = [];
  const add = (g, limit) => {
    const r = js.search(g, limit, false);
    lines.push([text(g), limit, r.count, r.sol ? text(r.sol) : '-', hex(stepBytes(g))].join(' '));
  };
  add(zeros(), 1); add(zeros(), 2); add(zeros(), 50);
  for (let i = 0; i < count; i++) {
    useStream(rng);
    const solution = js.search(zeros(), 1, true).sol;
    const g = solution.slice();
    const remove = 5 + rng.below(50);
    for (let k = 0; k < remove; k++) g[rng.below(81)] = 0;
    add(g, 2); add(g, 50);
    // Change one clue: usually unsolvable, sometimes with the same digit twice in a row, column or box.
    const filled = g.map((v, k) => (v ? k : -1)).filter((k) => k >= 0);
    const at = filled[rng.below(filled.length)];
    g[at] = (g[at] % 9) + 1;
    add(g, 2);
  }
  add(solutionOf(rng), 2);
  return lines;
}
function solutionOf(rng) { useStream(rng); return js.search(zeros(), 1, true).sol; }

// Scripted games: level clues solution | moves, each "action:cell:digit:checksum of the state after it"
// Actions: e enter, n note, x erase, u undo, h hint, k keep playing, g give up. Refused moves are included.
export function games({ count, movesPerGame }) {
  const rng = new SplitMix64(4242n), lines = [];
  for (let i = 0; i < count; i++) {
    const level = i % 3;
    const a = generate(mix64(BigInt(9000000 + i)), level, null, MAX_ATTEMPTS);
    newGame(level, a.puzzle, a.solution);
    const careful = i % 2 === 0; // half the games mostly play the right digit, so they reach a win
    const moves = [];
    const n = careful ? movesPerGame * 2 : movesPerGame;
    for (let m = 0; m < n; m++) {
      const S = game();
      const roll = rng.below(100), cell = rng.below(81);
      let digit = careful && rng.below(20) ? S.solution[cell] : 1 + rng.below(9), act = 'e';
      if (roll >= 97) act = 'h'; else if (roll >= 90) act = 'u'; else if (roll >= 85) act = 'x'; else if (roll >= 60) act = 'n';
      if (S.status === 'failed' && rng.below(2)) act = 'k';
      if (m === n - 2 && i % 4 === 1) act = 'g';
      if (act === 'n') digit = 1 + rng.below(9);
      S.sel = cell;
      if (act === 'e') js.input(digit, false);
      else if (act === 'n') js.input(digit, true);
      else if (act === 'x') js.erase();
      else if (act === 'u') js.undo();
      else if (act === 'g') js.giveUp();
      else if (act === 'k') { if (S.status === 'failed') { S.unlimited = true; S.status = 'playing'; } }
      // With a finished cell selected the old hint picks at random, which the engine replaces on purpose.
      else if (S.puzzle[cell] || S.values[cell] === S.solution[cell]) act = '-';
      else js.hint();
      if (act !== '-') moves.push([act, cell, digit, hex(gameBytes(game()))].join(':'));
    }
    lines.push([level, text(a.puzzle), text(a.solution), moves.join(',')].join(' '));
  }
  return lines;
}
