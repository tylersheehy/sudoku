// Makes one puzzle in the background, so the page never freezes while searching. Started by new-puzzle.js.
import create from './wasm/sudoku.js';

const MAX_ATTEMPTS = 4096;
const STEPS_AT = 256, STEPS_SIZE = 262144;

self.addEventListener('message', async ({ data }) => {
  try {
    self.postMessage({ puzzle: await makePuzzle(data) });
  } catch (err) {
    self.postMessage({ error: String(err?.message || err) });
  }
});

// level: 0-5. Then either day (YYYYMMDD) for a daily puzzle, or technique (0-11, or -1 for any).
async function makePuzzle({ level, day, technique, withSteps }) {
  const engine = await create();
  const at = engine._malloc(STEPS_AT + STEPS_SIZE);
  if (!at) throw new Error('Out of memory');
  let hit = 1;
  if (day) {
    const r = engine._generate_daily(day, level, at, at + 81);
    if (r < 0) throw new Error('Daily puzzle failed: ' + r);
  } else {
    const [lo, hi] = crypto.getRandomValues(new Uint32Array(2));
    hit = engine._generate_puzzle(lo, hi, level, technique, MAX_ATTEMPTS, at, at + 81, at + 162);
    if (hit < 0) throw new Error('New puzzle failed: ' + hit);
  }
  const bytes = (from, size) => engine.HEAPU8.slice(at + from, at + from + size);
  const puzzle = { clues: [...bytes(0, 81)], solution: [...bytes(81, 81)], hit: hit === 1 };
  if (withSteps) {
    const size = engine._rate_steps(at, at + STEPS_AT, STEPS_SIZE);
    if (size < 0) throw new Error('Solving failed: ' + size);
    puzzle.steps = bytes(STEPS_AT, size);
  }
  return puzzle;
}
