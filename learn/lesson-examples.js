/* Learn: makes a fresh worked example for a technique. It asks for a new puzzle that needs the technique,
   follows its solution step by step, and stops at the moment the technique is used.
   Needs new-puzzle.js and lesson-steps.js. */
'use strict';

const SINGLE_TYPES = ['naked-single', 'hidden-single'];
const EXAMPLE_TRIES = 3; // each try is a long search of its own, so a second one is rarely needed

// Returns a new example (same shape as the ones in lessons-data.js), or null if none was found or the search was cancelled.
async function makeExample(type, previous) {
  for (let k = 0; k < EXAMPLE_TRIES; k++) {
    const made = await requestPuzzle(levelForType(type), { type, withSteps: true });
    if (!made) return null;
    const ex = made.hit ? exampleFromPuzzle(type, made) : null;
    if (ex && previous?.puzzle?.join('') !== ex.puzzle.join('')) return ex;
  }
  return null;
}

// Find the first use of the technique, and capture the board just before it.
function exampleFromPuzzle(type, made) {
  const step = readSteps(made.steps).find((s) => s.pat.type === type);
  if (!step) return null;
  const { g, cand } = step.before;
  const placed = [], elims = [];
  if (SINGLE_TYPES.includes(type)) {
    placed.push([step.pat.cells[0], step.pat.digit]);
  } else {
    // Candidates the technique crossed out: there before the step, gone after it.
    for (let i = 0; i < 81; i++) {
      if (g[i] || step.after.g[i]) continue;
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << (d - 1);
        if ((cand[i] & bit) && !(step.after.cand[i] & bit)) elims.push([i, d]);
      }
    }
    if (!elims.length) return null;
  }
  return { type, puzzle: made.clues, solution: made.solution, g, cand, pat: step.pat, elims, placed };
}
